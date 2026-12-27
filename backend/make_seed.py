"""Writes frontend/seed.json: invented sample data for the demo and local development."""
import json, pathlib, random
random.seed(7)
T = [ # id, name, group, base price, aliases, preparation, included, report time
("xray-chest","Chest X-ray (1 view)","X-ray",450,"xray x-ray chest pa view chhati ka xray छाती का एक्सरे एक्स रे","No fasting. Remove jewellery. Tell staff if you are or may be pregnant.","1 view, digital film, report","Same day"),
("xray-knee","Knee X-ray (2 views)","X-ray",600,"xray x-ray knee ghutna ghutne ka xray घुटने का एक्सरे एक्स रे","No fasting. Tell staff if you are or may be pregnant.","2 views of 1 knee, digital film, report","Same day"),
("xray-spine","Lower back X-ray (2 views)","X-ray",750,"xray x-ray lumbar spine ls back kamar ka xray कमर का एक्सरे एक्स रे","No fasting. Tell staff if you are or may be pregnant.","2 views, digital film, report","Same day"),
("xray-hand","Hand or wrist X-ray (2 views)","X-ray",500,"xray x-ray hand wrist haath kalai fracture हाथ का एक्सरे एक्स रे","No fasting. Tell staff if you are or may be pregnant.","2 views of 1 hand, digital film, report","Same day"),
("cbc","CBC (complete blood count)","Blood",320,"blood test khoon ki jaanch cbc hemogram haemoglobin platelets खून की जांच सीबीसी","No fasting needed.","Sample collection, report","Same day"),
("sugar-fasting","Fasting blood sugar","Blood",90,"blood test sugar glucose fbs diabetes khoon ki jaanch शुगर की जांच मधुमेह","Usually 8 to 12 hours without food; water is fine. If you take diabetes medicine, ask your doctor first.","Sample collection, report","Same day"),
("hba1c","HbA1c (3-month sugar)","Blood",480,"blood test sugar diabetes hba1c glycated khoon ki jaanch शुगर","No fasting needed.","Sample collection, report","Same day"),
("lipid","Lipid profile (cholesterol)","Blood",620,"blood test cholesterol heart lipid triglycerides khoon ki jaanch कोलेस्ट्रॉल","Some labs ask for 9 to 12 hours without food. Confirm with the centre.","Sample collection, report","Same day"),
("thyroid","Thyroid profile (T3, T4, TSH)","Blood",520,"blood test thyroid tsh t3 t4 khoon ki jaanch थायराइड","Usually no fasting. If you take thyroid medicine, ask when to give the sample.","Sample collection, report","Next day"),
("lft","Liver function test","Blood",680,"blood test liver lft sgpt sgot jaundice khoon ki jaanch लिवर","Ask the centre if fasting is needed.","Sample collection, report","Same day"),
("kft","Kidney function test","Blood",690,"blood test kidney kft rft creatinine urea khoon ki jaanch किडनी","Usually no fasting. Confirm with the centre.","Sample collection, report","Same day"),
("vitamin-d","Vitamin D","Blood",1250,"blood test vitamin d d3 khoon ki jaanch विटामिन डी","No fasting needed.","Sample collection, report","Next day"),
("vitamin-b12","Vitamin B12","Blood",890,"blood test vitamin b12 khoon ki jaanch विटामिन","Ask the centre if fasting is needed.","Sample collection, report","Next day"),
("urine","Urine routine","Urine",150,"urine test peshab ki jaanch पेशाब की जांच","Collect a mid-stream sample in the container the centre gives you.","Container, report","Same day"),
("ecg","ECG","Heart",300,"ecg ekg heart dil ki jaanch दिल की जांच ईसीजी","No fasting. Wear a loose top.","12-lead ECG, printout","At once"),
("echo","2D echo","Heart",1700,"echo echocardiography heart dil ki jaanch दिल की जांच इको","No fasting for a standard echo.","Scan, report","Same day"),
("usg-abdomen","Whole abdomen ultrasound","Scan",1200,"ultrasound sonography usg abdomen pet ka सोनोग्राफी पेट","Often about 6 hours without food and a full bladder. Confirm with the centre.","Scan, film, report","Same day"),
("ct-head","CT head (plain)","Scan",2600,"ct scan head brain sir ka सीटी स्कैन सिर","Remove metal from head and neck. Tell staff if you are or may be pregnant.","Plain scan, film, report","Same day"),
("mri-brain","MRI brain (plain)","Scan",6200,"mri scan brain head dimag एमआरआई दिमाग","Tell staff about any pacemaker, implant or metal in the body before booking.","Plain scan, film, report","Next day"),
("mri-spine","MRI lower back (plain)","Scan",6500,"mri scan spine lumbar back kamar एमआरआई कमर","Tell staff about any pacemaker, implant or metal in the body before booking.","Plain scan, film, report","Next day"),
]
A = {"Vijay Nagar":(22.7533,75.8937),"Palasia":(22.7244,75.8839),"Rajwada":(22.7185,75.8553),"Bhawarkua":(22.6930,75.8675),"Annapurna":(22.6990,75.8330),"LIG":(22.7400,75.8870),"Khajrana":(22.7330,75.9060),"Bengali Square":(22.7170,75.9080),"Airport Road":(22.7280,75.8200),"Rau":(22.6360,75.8130)}
ALL=[t[0] for t in T]; LAB=[t[0] for t in T if t[2] in("Blood","Urine")]; IMG=[t[0] for t in T if t[2] in("X-ray","Scan","Heart")]
NOXL=[i for i in ALL if not i.startswith(("mri","ct"))]
H = [ # name, kind, area, factor, nabl, home, open, close, cap, rating, count, tests, checked days ago
("Sarus Hospital","Hospital","Vijay Nagar",1.32,1,1,8,20,3,4.5,212,ALL,6),
("Papiha Diagnostics","Diagnostic centre","Vijay Nagar",.92,1,1,7,21,2,4.4,168,ALL,3),
("Bulbul Path Lab","Path lab","LIG",.74,1,1,7,19,2,4.2,95,LAB,9),
("Dhanesh Hospital","Hospital","Palasia",1.18,1,0,8,20,3,4.1,140,ALL,14),
("Hariyal Scan Centre","Scan centre","Palasia",.86,0,0,9,20,2,4.3,77,IMG,5),
("Baya Clinic","Clinic","Rajwada",.70,0,0,9,18,1,3.8,41,NOXL,21),
("Chakor Hospital","Hospital","Bhawarkua",1.05,1,0,8,20,2,4.0,118,ALL,11),
("Maina Labs","Path lab","Bhawarkua",.68,0,1,7,17,2,4.0,63,LAB,18),
("Kotwal Imaging","Scan centre","Annapurna",.80,1,0,8,19,2,4.6,104,IMG,4),
("Shama Diagnostics","Diagnostic centre","Bengali Square",.88,1,1,7,20,2,4.3,86,NOXL,8),
("Munia Health Centre","Clinic","Airport Road",.72,0,0,9,17,1,3.9,29,NOXL,26),
("Khanjan Hospital","Hospital","Rau",.96,0,0,8,18,2,3.9,52,ALL,75),
]
hs,ps=[],[]
for i,(n,k,a,f,nabl,home,o,c,cap,r,rc,ts,chk) in enumerate(H,1):
    la,ln=A[a]
    hs.append(dict(id=i,name=n,kind=k,area=a,lat=round(la+random.uniform(-.006,.006),5),lng=round(ln+random.uniform(-.006,.006),5),nabl=bool(nabl),home=bool(home),open=o,close=c,cap=cap,closed_sunday=k in("Path lab","Clinic"),rating=r,rating_count=rc,sample=True))
    for t in T:
        if t[0] in ts: ps.append(dict(hospital_id=i,test_id=t[0],amount=int(round(t[3]*f*random.uniform(.9,1.1)/10)*10),checked_ago=chk))
C=[
dict(title="Sugar and BP checkup morning",organiser="Papiha Diagnostics",area="Vijay Nagar",in_days=3,start="08:00",end="11:00",tests=["sugar-fasting"],services="Blood pressure, height and weight",capacity=60,who="Adults 18 and over",bring="Any ID, old reports",not_free="Medicines and follow-up tests",ago=1),
dict(title="Heart checkup camp",organiser="Dhanesh Hospital",area="Palasia",in_days=6,start="09:00",end="14:00",tests=["ecg","lipid"],services="Doctor consultation, blood pressure",capacity=80,who="Adults 40 and over",bring="Current medicine list",not_free="2D echo and angiography",ago=2),
dict(title="Eye and diabetes camp",organiser="Rajwada community group",area="Rajwada",in_days=9,start="10:00",end="16:00",tests=["sugar-fasting"],services="Eye test, reading glasses while stocks last",capacity=120,who="Everyone",bring="Any ID",not_free="Cataract surgery",ago=2),
dict(title="Women's health day",organiser="Chakor Hospital",area="Bhawarkua",in_days=13,start="09:00",end="13:00",tests=["cbc","thyroid"],services="Consultation with a woman doctor",capacity=50,who="Women 18 and over",bring="Old reports, if any",not_free="Ultrasound",ago=1),
]
for i,c in enumerate(C,1):
    la,ln=A[c["area"]]; c.update(id=i,lat=la+.003,lng=ln-.003,source_url="",status="approved",sample=True)
out=dict(tests=[dict(zip(("id","name","group","base","aliases","prep","includes","report"),t)) for t in T],areas=[dict(name=k,lat=v[0],lng=v[1]) for k,v in A.items()],hospitals=hs,prices=ps,camps=C)
for t in out["tests"]: t.pop("base")
def rows(l): return "[\n"+",\n".join(json.dumps(x,ensure_ascii=False) for x in l)+"\n]"
p=pathlib.Path(__file__).parent.parent/"frontend/seed.json"
p.write_text("{"+",\n".join(f'"{k}":{rows(v)}' for k,v in out.items())+"}",encoding="utf-8")
print(len(hs),"centres",len(ps),"prices")
