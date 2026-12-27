"""Jaanch API: compare test prices, book slots, find free checkup camps."""
import hashlib, hmac, json, logging, os, re, secrets, time
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import JSON, ForeignKey, String, UniqueConstraint, create_engine, delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

log = logging.getLogger("jaanch")
IST = ZoneInfo("Asia/Kolkata")
PROD = os.getenv("APP_ENV", "development") == "production"
SECRET = os.getenv("SECRET_KEY", "dev-secret")
ADMIN_KEY = os.getenv("ADMIN_KEY", "dev-admin")
DB_URL = os.getenv("DATABASE_URL", "sqlite:///./jaanch.db")
SEED = os.getenv("SEED_SAMPLE", "false" if PROD else "true") == "true"
FRONT = Path(__file__).parent.parent / "frontend"
STALE_DAYS, SLOT_MIN, NOTICE_HOURS, DAYS_AHEAD = 60, 30, 2, 7

if PROD and (SECRET == "dev-secret" or ADMIN_KEY == "dev-admin"):
    raise RuntimeError("Set SECRET_KEY and ADMIN_KEY before running in production")

engine = create_engine(DB_URL, connect_args={"check_same_thread": False, "timeout": 20} if DB_URL.startswith("sqlite") else {})
SessionLocal = sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase): ...

class Test(Base):
    __tablename__ = "tests"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str]; group: Mapped[str] = mapped_column("category"); aliases: Mapped[str]
    prep: Mapped[str]; includes: Mapped[str]; report: Mapped[str]

class Area(Base):
    __tablename__ = "areas"
    name: Mapped[str] = mapped_column(primary_key=True)
    lat: Mapped[float]; lng: Mapped[float]

class Hospital(Base):
    __tablename__ = "hospitals"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]; kind: Mapped[str]; area: Mapped[str]
    lat: Mapped[float]; lng: Mapped[float]
    nabl: Mapped[bool] = mapped_column(default=False); home: Mapped[bool] = mapped_column(default=False)
    open: Mapped[int] = mapped_column("open_hour", default=9); close: Mapped[int] = mapped_column("close_hour", default=18)
    cap: Mapped[int] = mapped_column(default=1); closed_sunday: Mapped[bool] = mapped_column(default=False)
    rating: Mapped[float | None]; rating_count: Mapped[int] = mapped_column(default=0)
    sample: Mapped[bool] = mapped_column(default=False)

class Price(Base):
    __tablename__ = "prices"
    hospital_id: Mapped[int] = mapped_column(ForeignKey("hospitals.id"), primary_key=True)
    test_id: Mapped[str] = mapped_column(ForeignKey("tests.id"), primary_key=True)
    amount: Mapped[int]; checked_on: Mapped[date]

class Camp(Base):
    __tablename__ = "camps"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str]; organiser: Mapped[str]; area: Mapped[str]
    lat: Mapped[float]; lng: Mapped[float]; day: Mapped[date]
    start: Mapped[str] = mapped_column("start_time"); end: Mapped[str] = mapped_column("end_time")
    tests: Mapped[list] = mapped_column(JSON, default=list)
    services: Mapped[str] = mapped_column(default=""); capacity: Mapped[int] = mapped_column(default=50)
    who: Mapped[str] = mapped_column(default="Everyone"); bring: Mapped[str] = mapped_column(default="")
    not_free: Mapped[str] = mapped_column(default=""); source_url: Mapped[str] = mapped_column(default="")
    status: Mapped[str] = mapped_column(default="pending"); checked_on: Mapped[date | None]
    sample: Mapped[bool] = mapped_column(default=False)

class Booking(Base):
    """A test visit or a camp place. (slot_key, seat) is unique, so a seat cannot be sold twice."""
    __tablename__ = "bookings"
    __table_args__ = (UniqueConstraint("slot_key", "seat"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(unique=True)
    kind: Mapped[str]; phone: Mapped[str] = mapped_column(index=True); name: Mapped[str]
    guardian: Mapped[bool] = mapped_column(default=False)
    hospital_id: Mapped[int | None] = mapped_column(ForeignKey("hospitals.id"))
    camp_id: Mapped[int | None] = mapped_column(ForeignKey("camps.id"))
    place: Mapped[str]; items: Mapped[list] = mapped_column(JSON); total: Mapped[int]
    start: Mapped[str] = mapped_column("start_at"); slot_key: Mapped[str]; seat: Mapped[int | None]
    status: Mapped[str] = mapped_column(default="requested")
    rating: Mapped[int | None]; consent_at: Mapped[str]; created_at: Mapped[str]

class Otp(Base):
    __tablename__ = "otps"
    phone: Mapped[str] = mapped_column(primary_key=True)
    digest: Mapped[str]; expires: Mapped[float]; tries: Mapped[int] = mapped_column(default=0)
    window: Mapped[float]; sent: Mapped[int] = mapped_column(default=1)

class Report(Base):
    __tablename__ = "reports"
    id: Mapped[int] = mapped_column(primary_key=True)
    hospital_id: Mapped[int] = mapped_column(ForeignKey("hospitals.id")); test_id: Mapped[str]
    charged: Mapped[int]; created_at: Mapped[str]; done: Mapped[bool] = mapped_column(default=False)


def now(): return datetime.now(IST)
def row(o, *skip): return {a.key: getattr(o, a.key) for a in o.__mapper__.column_attrs if a.key not in skip}
def db():
    with SessionLocal() as s: yield s

def seed(s: Session):
    d = json.loads((FRONT / "seed.json").read_text("utf-8")); today = now().date()
    if not s.scalar(select(Test).limit(1)):   # the test catalogue and areas are real data, always needed
        s.add_all(Test(**t) for t in d["tests"]); s.add_all(Area(**a) for a in d["areas"]); s.commit()
    if SEED and not s.scalar(select(Hospital).limit(1)):
        s.add_all(Hospital(**{k: v for k, v in h.items() if k != "id"}) for h in d["hospitals"]); s.flush()
        s.add_all(Price(hospital_id=p["hospital_id"], test_id=p["test_id"], amount=p["amount"], checked_on=today - timedelta(p["checked_ago"])) for p in d["prices"])
        for c in d["camps"]:
            c = {k: v for k, v in c.items() if k != "id"}
            s.add(Camp(day=today + timedelta(c.pop("in_days")), checked_on=today - timedelta(c.pop("ago")), **c))
        s.commit()

Base.metadata.create_all(engine)
with SessionLocal() as _s: seed(_s)
app = FastAPI(title="Jaanch API", docs_url=None if PROD else "/docs")


# ---------- slots ----------
def day_slots(s, h: Hospital, day: date):
    if h.closed_sunday and day.weekday() == 6: return []
    if not 0 <= (day - now().date()).days < DAYS_AHEAD: return []
    prefix, first = f"h{h.id}|{day}", (now() + timedelta(hours=NOTICE_HOURS)).strftime("%Y-%m-%dT%H:%M")
    taken: dict[str, int] = {}
    for k in s.scalars(select(Booking.slot_key).where(Booking.slot_key.startswith(prefix), Booking.seat.is_not(None))):
        taken[k] = taken.get(k, 0) + 1
    out = []
    for m in range(h.open * 60, h.close * 60, SLOT_MIN):
        at = f"{day}T{m // 60:02}:{m % 60:02}"
        if at >= first: out.append({"at": at, "left": h.cap - taken.get(f"h{h.id}|{at}", 0)})
    return out

def next_slot(s, h):
    for i in range(DAYS_AHEAD):
        for x in day_slots(s, h, now().date() + timedelta(i)):
            if x["left"] > 0: return x["at"]
    return None

def claim(s, key, cap, **fields):
    """Take the first free seat. The database rejects a duplicate, so two people cannot win the same one."""
    if s.scalar(select(Booking).where(Booking.slot_key == key, Booking.phone == fields["phone"], Booking.name == fields["name"], Booking.seat.is_not(None))):
        raise HTTPException(409, "You already have this booking")
    taken = set(s.scalars(select(Booking.seat).where(Booking.slot_key == key, Booking.seat.is_not(None))))
    for seat in (x for x in range(cap) if x not in taken):
        b = Booking(code="J" + "".join(secrets.choice("ABCDEFGHJKMNPQRSTUVWXYZ23456789") for _ in range(6)), slot_key=key, seat=seat, created_at=now().isoformat(), consent_at=now().isoformat(), **fields)
        s.add(b)
        try: s.commit(); return b
        except IntegrityError: s.rollback()
    raise HTTPException(409, "That time just filled up. Please pick another.")


# ---------- public ----------
@app.get("/api/config")
def config(): return {"app": "jaanch", "dev": not PROD}

def camp_row(s, c):
    used = len(s.scalars(select(Booking.id).where(Booking.slot_key == f"c{c.id}", Booking.seat.is_not(None))).all())
    return {**row(c), "left": max(0, c.capacity - used)}

@app.get("/api/catalog")
def catalog(s: Session = Depends(db)):
    today = now().date()
    return {
        "tests": [row(t) for t in s.scalars(select(Test))], "areas": [row(a) for a in s.scalars(select(Area))],
        "hospitals": [{**row(h), "next": next_slot(s, h)} for h in s.scalars(select(Hospital))],
        "prices": [row(p) for p in s.scalars(select(Price).where(Price.checked_on >= today - timedelta(STALE_DAYS)))],
        "camps": [camp_row(s, c) for c in s.scalars(select(Camp).where(Camp.status == "approved", Camp.day >= today).order_by(Camp.day))]}

@app.get("/api/slots")
def slots(hospital: int, day: date, s: Session = Depends(db)):
    h = s.get(Hospital, hospital)
    if not h: raise HTTPException(404, "Centre not found")
    return day_slots(s, h, day)


# ---------- sign-in by OTP ----------
def sign(text): return hmac.new(SECRET.encode(), text.encode(), hashlib.sha256).hexdigest()

def send_message(phone, text):
    """Connect your SMS or WhatsApp provider here."""
    if PROD: raise HTTPException(503, "Messages are not set up yet")
    log.warning("DEV message to %s: %s", phone, text)

def notify(phone, text):
    """Booking updates must never undo a booking, so a failed message is only logged."""
    try: send_message(phone, text)
    except Exception: log.exception("message not sent")

class Phone(BaseModel):
    phone: str
    @field_validator("phone")
    @classmethod
    def indian(cls, v):
        v = re.sub(r"^(\+?91|0)(?=\d{10}$)", "", re.sub(r"[\s-]", "", v))
        if not re.fullmatch(r"[6-9]\d{9}", v): raise ValueError("Enter a 10-digit Indian mobile number")
        return v
class Verify(Phone): code: str

@app.post("/api/otp")
def otp(b: Phone, s: Session = Depends(db)):
    t, o, code = time.time(), s.get(Otp, b.phone), f"{secrets.randbelow(10**6):06}"
    if o and t - o.window < 600:
        if o.sent >= 3: raise HTTPException(429, "Too many codes. Try again in 10 minutes.")
        o.sent += 1
    elif o: o.window, o.sent = t, 1
    else: o = Otp(phone=b.phone, window=t, sent=1); s.add(o)
    o.digest, o.expires, o.tries = sign(b.phone + code), t + 300, 0
    s.commit(); send_message(b.phone, f"{code} is your Jaanch code. It works for 5 minutes.")
    return {"sent": True, **({} if PROD else {"dev_code": code})}

@app.post("/api/otp/verify")
def verify(b: Verify, s: Session = Depends(db)):
    o = s.get(Otp, b.phone)
    if not o or o.expires < time.time() or o.tries >= 5: raise HTTPException(400, "This code has expired. Ask for a new one.")
    o.tries += 1; s.commit()
    if not hmac.compare_digest(o.digest, sign(b.phone + b.code.strip())): raise HTTPException(400, "That code is not right")
    o.expires = 0; s.commit()
    body = f"{b.phone}.{int(time.time()) + 30 * 86400}"
    return {"token": f"{body}.{sign('token' + body)}", "phone": b.phone}

def me(authorization: str = Header("")):
    try:
        phone, exp, sig = authorization.removeprefix("Bearer ").split(".")
        assert hmac.compare_digest(sig, sign(f"token{phone}.{exp}")) and int(exp) > time.time()
        return phone
    except Exception: raise HTTPException(401, "Please verify your phone number") from None


# ---------- bookings ----------
class Person(BaseModel):
    name: str = Field(min_length=2, max_length=80); guardian: bool = False; consent: Literal[True]
class NewBooking(Person):
    hospital_id: int; test_ids: list[str] = Field(min_length=1, max_length=20); at: str; total: int

def pub(b): return row(b, "slot_key", "seat", "id", "consent_at")

@app.post("/api/bookings", status_code=201)
def book(b: NewBooking, phone=Depends(me), s: Session = Depends(db)):
    h, ids = s.get(Hospital, b.hospital_id), list(dict.fromkeys(b.test_ids))
    if not h: raise HTTPException(404, "Centre not found")
    ps = s.scalars(select(Price).where(Price.hospital_id == h.id, Price.test_id.in_(ids), Price.checked_on >= now().date() - timedelta(STALE_DAYS))).all()
    if len(ps) != len(ids): raise HTTPException(409, "This centre no longer lists one of these tests")
    if sum(p.amount for p in ps) != b.total: raise HTTPException(409, "The price has changed. Please check it again.")
    try: day = date.fromisoformat(b.at[:10])
    except ValueError: raise HTTPException(422, "Bad time") from None
    if b.at not in [x["at"] for x in day_slots(s, h, day)]: raise HTTPException(409, "That time is not available")
    out = claim(s, f"h{h.id}|{b.at}", h.cap, kind="test", phone=phone, name=b.name.strip(), guardian=b.guardian, hospital_id=h.id, place=h.name,
                items=[{"id": p.test_id, "name": s.get(Test, p.test_id).name, "amount": p.amount} for p in ps], total=b.total, start=b.at)
    notify(phone, f"Booking {out.code} requested at {h.name}. We will confirm soon.")
    return pub(out)

@app.post("/api/camps/{cid}/register", status_code=201)
def register(cid: int, b: Person, phone=Depends(me), s: Session = Depends(db)):
    c = s.get(Camp, cid)
    if not c or c.status != "approved" or f"{c.day}T{c.end}" < now().strftime("%Y-%m-%dT%H:%M"): raise HTTPException(404, "This camp is not open")
    out = claim(s, f"c{c.id}", c.capacity, kind="camp", phone=phone, name=b.name.strip(), guardian=b.guardian, camp_id=c.id, place=c.title, items=[], total=0, start=f"{c.day}T{c.start}")
    return pub(out)

@app.get("/api/bookings")
def mine(phone=Depends(me), s: Session = Depends(db)):
    return [pub(b) for b in s.scalars(select(Booking).where(Booking.phone == phone).order_by(Booking.start.desc()))]

def own(s, code, phone):
    b = s.scalar(select(Booking).where(Booking.code == code, Booking.phone == phone))
    if not b: raise HTTPException(404, "Booking not found")
    return b

@app.post("/api/bookings/{code}/cancel")
def cancel(code: str, phone=Depends(me), s: Session = Depends(db)):
    b = own(s, code, phone)
    if b.status not in ("requested", "confirmed"): raise HTTPException(409, "This booking can no longer be cancelled")
    b.status, b.seat = "cancelled", None; s.commit(); return pub(b)

class Rate(BaseModel): stars: int = Field(ge=1, le=5)

@app.post("/api/bookings/{code}/rate")
def rate(code: str, r: Rate, phone=Depends(me), s: Session = Depends(db)):
    b = own(s, code, phone)
    if b.status != "completed" or b.rating or not b.hospital_id: raise HTTPException(409, "Only a completed visit can be rated, once")
    h = s.get(Hospital, b.hospital_id, with_for_update=True)
    h.rating = round(((h.rating or 0) * h.rating_count + r.stars) / (h.rating_count + 1), 2); h.rating_count += 1; b.rating = r.stars
    s.commit(); return pub(b)

@app.delete("/api/me")
def forget(phone=Depends(me), s: Session = Depends(db)):
    s.execute(delete(Booking).where(Booking.phone == phone)); s.execute(delete(Otp).where(Otp.phone == phone)); s.commit()
    return {"deleted": True}

class Wrong(BaseModel): hospital_id: int; test_id: str; charged: int = Field(gt=0, le=1_000_000)

@app.post("/api/reports", status_code=201)
def report(r: Wrong, phone=Depends(me), s: Session = Depends(db)):
    if not s.get(Price, (r.hospital_id, r.test_id)): raise HTTPException(404, "Price not found")
    s.add(Report(**r.model_dump(), created_at=now().isoformat())); s.commit(); return {"ok": True}

class CampIn(BaseModel):
    title: str = Field(min_length=4, max_length=120); organiser: str = Field(min_length=2, max_length=120); area: str
    day: date; start: str = Field(pattern=r"^\d\d:\d\d$"); end: str = Field(pattern=r"^\d\d:\d\d$")
    tests: list[str] = []; services: str = Field("", max_length=300); capacity: int = Field(50, ge=1, le=5000)
    who: str = Field("Everyone", max_length=120); bring: str = Field("", max_length=200); not_free: str = Field("", max_length=200)
    source_url: str = Field("", max_length=400, pattern=r"^(https?://.*)?$")

def add_camp(s, b, **extra):
    a = s.get(Area, b.area)
    if not a or b.day < now().date() or b.end <= b.start: raise HTTPException(422, "Check the area, date and times")
    known = set(s.scalars(select(Test.id)))
    c = Camp(**{**b.model_dump(), "tests": [t for t in b.tests if t in known]}, lat=a.lat, lng=a.lng, **extra); s.add(c); s.commit(); return row(c)

@app.post("/api/camps/suggest", status_code=201)
def suggest(b: CampIn, phone=Depends(me), s: Session = Depends(db)): return add_camp(s, b, status="pending")


# ---------- private console ----------
def admin(x_admin_key: str = Header("")):
    if not hmac.compare_digest(x_admin_key.encode(), ADMIN_KEY.encode()): raise HTTPException(401, "Wrong console key")
guard = [Depends(admin)]

@app.get("/api/admin/all", dependencies=guard)
def overview(s: Session = Depends(db)):
    return {"bookings": [row(b, "slot_key", "seat") for b in s.scalars(select(Booking).order_by(Booking.start))],
            "prices": [row(p) for p in s.scalars(select(Price))], "reports": [row(r) for r in s.scalars(select(Report).where(Report.done.is_(False)))],
            "camps": [camp_row(s, c) for c in s.scalars(select(Camp).order_by(Camp.day))]}

class Status(BaseModel): status: Literal["confirmed", "completed", "no-show", "cancelled"]
NEXT = {"requested": {"confirmed", "cancelled"}, "confirmed": {"completed", "no-show", "cancelled"}}

@app.post("/api/admin/bookings/{code}", dependencies=guard)
def set_status(code: str, b: Status, s: Session = Depends(db)):
    k = s.scalar(select(Booking).where(Booking.code == code))
    if not k: raise HTTPException(404, "Booking not found")
    if b.status not in NEXT.get(k.status, ()): raise HTTPException(409, f"A {k.status} booking cannot become {b.status}")
    k.status = b.status
    if b.status == "cancelled": k.seat = None
    s.commit(); notify(k.phone, f"Booking {k.code} is now {b.status}."); return row(k)

class PriceIn(BaseModel): hospital_id: int; test_id: str; amount: int = Field(gt=0, le=1_000_000)

@app.put("/api/admin/prices", dependencies=guard)
def set_price(b: PriceIn, s: Session = Depends(db)):
    if not s.get(Hospital, b.hospital_id) or not s.get(Test, b.test_id): raise HTTPException(404, "Centre or test not found")
    p = s.merge(Price(**b.model_dump(), checked_on=now().date()))
    for r in s.scalars(select(Report).where(Report.hospital_id == b.hospital_id, Report.test_id == b.test_id)): r.done = True
    s.commit(); return row(p)

class HospitalIn(BaseModel):
    name: str = Field(min_length=3, max_length=120); kind: str = Field("Diagnostic centre", max_length=40); area: str
    lat: float = Field(ge=22.4, le=23.0); lng: float = Field(ge=75.5, le=76.2)
    nabl: bool = False; home: bool = False; closed_sunday: bool = False
    open: int = Field(9, ge=0, le=23); close: int = Field(18, ge=1, le=24); cap: int = Field(1, ge=1, le=50)

@app.post("/api/admin/hospitals", dependencies=guard, status_code=201)
def add_hospital(b: HospitalIn, s: Session = Depends(db)):
    if b.close <= b.open or not s.get(Area, b.area): raise HTTPException(422, "Check the area and opening hours")
    h = Hospital(**b.model_dump()); s.add(h); s.commit(); return row(h)

@app.post("/api/admin/camps", dependencies=guard, status_code=201)
def new_camp(b: CampIn, s: Session = Depends(db)): return add_camp(s, b, status="approved", checked_on=now().date())

class CampStatus(BaseModel): status: Literal["approved", "rejected"]

@app.post("/api/admin/camps/{cid}", dependencies=guard)
def camp_status(cid: int, b: CampStatus, s: Session = Depends(db)):
    c = s.get(Camp, cid)
    if not c: raise HTTPException(404, "Camp not found")
    c.status, c.checked_on = b.status, now().date(); s.commit(); return row(c)

app.mount("/", StaticFiles(directory=FRONT, html=True))
