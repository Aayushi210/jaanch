import os, tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.mkdtemp()}/t.db")
from fastapi.testclient import TestClient
from backend.main import IST, app
c = TestClient(app); ADMIN = {"X-Admin-Key": "dev-admin"}; n = iter(range(9000000000, 9000009999))

def login():
    p = str(next(n)); code = c.post("/api/otp", json={"phone": p}).json()["dev_code"]
    return {"Authorization": "Bearer " + c.post("/api/otp/verify", json={"phone": p, "code": code}).json()["token"]}
def order(h=1, test="cbc"):
    cat = c.get("/api/catalog").json()
    amt = next(p["amount"] for p in cat["prices"] if p["hospital_id"] == h and p["test_id"] == test)
    return {"hospital_id": h, "test_ids": [test], "at": next(x["next"] for x in cat["hospitals"] if x["id"] == h), "total": amt, "name": "Test Person", "consent": True}

def test_catalog_hides_stale_prices():
    d = c.get("/api/catalog").json()
    assert len(d["tests"]) == 20 and len(d["hospitals"]) == 12 and len(d["camps"]) == 4
    assert not [p for p in d["prices"] if p["hospital_id"] == 12]  # checked 75 days ago
def test_otp_rules():
    assert c.post("/api/otp", json={"phone": "12345"}).status_code == 422
    p = str(next(n)); code = c.post("/api/otp", json={"phone": "+91 " + p}).json()["dev_code"]
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(5): assert c.post("/api/otp/verify", json={"phone": p, "code": wrong}).status_code == 400
    assert c.post("/api/otp/verify", json={"phone": p, "code": code}).status_code == 400  # locked
    assert [c.post("/api/otp", json={"phone": p}).status_code for _ in range(3)] == [200, 200, 429]
def test_auth_needed():
    assert c.get("/api/bookings").status_code == 401
    assert c.get("/api/bookings", headers={"Authorization": "Bearer 9000000000.9999999999.bad"}).status_code == 401
    assert c.get("/api/admin/all").status_code == 401
def test_book_confirm_complete_rate():
    h, o = login(), order()
    assert c.post("/api/bookings", json={**o, "total": 1}, headers=h).status_code == 409
    assert c.post("/api/bookings", json={**o, "consent": False}, headers=h).status_code == 422
    b = c.post("/api/bookings", json=o, headers=h).json(); assert b["status"] == "requested"
    assert c.get("/api/bookings", headers=login()).json() == []
    assert c.post(f"/api/bookings/{b['code']}/cancel", headers=login()).status_code == 404
    assert c.post(f"/api/bookings/{b['code']}/rate", json={"stars": 5}, headers=h).status_code == 409
    for st in ("confirmed", "completed"): assert c.post(f"/api/admin/bookings/{b['code']}", json={"status": st}, headers=ADMIN).status_code == 200
    assert c.post(f"/api/bookings/{b['code']}/rate", json={"stars": 5}, headers=h).json()["rating"] == 5
def test_last_seat_sold_once():
    o = order(6); users = [login() for _ in range(8)]  # centre 6 takes one patient per slot
    with ThreadPoolExecutor(8) as ex: codes = list(ex.map(lambda u: c.post("/api/bookings", json=o, headers=u).status_code, users))
    assert sorted(codes) == [201] + [409] * 7
def test_cancel_frees_seat():
    o, a = order(11), login(); b = c.post("/api/bookings", json=o, headers=a).json()
    assert c.post("/api/bookings", json=o, headers=login()).status_code == 409
    c.post(f"/api/bookings/{b['code']}/cancel", headers=a)
    assert c.post("/api/bookings", json=o, headers=login()).status_code == 201
def test_camps():
    h, p = login(), {"name": "Test Person", "consent": True}
    assert c.post("/api/camps/1/register", json=p, headers=h).status_code == 201
    assert c.post("/api/camps/1/register", json=p, headers=h).status_code == 409
    new = {"title": "Free BP day", "organiser": "Local club", "area": "LIG", "day": str((datetime.now(IST) + timedelta(2)).date()), "start": "09:00", "end": "12:00"}
    s = c.post("/api/camps/suggest", json=new, headers=h).json(); ids = lambda: [x["id"] for x in c.get("/api/catalog").json()["camps"]]
    assert s["id"] not in ids()
    c.post(f"/api/admin/camps/{s['id']}", json={"status": "approved"}, headers=ADMIN); assert s["id"] in ids()
    assert c.post("/api/camps/suggest", json={**new, "source_url": "javascript:alert(1)"}, headers=h).status_code == 422
def test_price_recheck_and_report():
    assert c.post("/api/reports", json={"hospital_id": 1, "test_id": "cbc", "charged": 900}, headers=login()).status_code == 201
    assert len(c.get("/api/admin/all", headers=ADMIN).json()["reports"]) == 1
    c.put("/api/admin/prices", json={"hospital_id": 1, "test_id": "cbc", "amount": 410}, headers=ADMIN)
    assert not c.get("/api/admin/all", headers=ADMIN).json()["reports"]
    c.put("/api/admin/prices", json={"hospital_id": 12, "test_id": "cbc", "amount": 300}, headers=ADMIN)
    assert [p for p in c.get("/api/catalog").json()["prices"] if p["hospital_id"] == 12]
def test_delete_me():
    h = login(); c.post("/api/bookings", json=order(4), headers=h)
    assert c.get("/api/bookings", headers=h).json(); c.delete("/api/me", headers=h); assert not c.get("/api/bookings", headers=h).json()
