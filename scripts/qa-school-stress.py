"""Mixed school load, payment races, cross-tenant cookies and DB reconciliation."""
from concurrent.futures import ThreadPoolExecutor, as_completed
import importlib.util
import json
from pathlib import Path
import time
from urllib.parse import urlencode

spec=importlib.util.spec_from_file_location("workflows",Path(__file__).with_name("qa-school-workflows.py"))
workflows=importlib.util.module_from_spec(spec)
spec.loader.exec_module(workflows)
STATE=workflows.STATE
manifest=json.loads((STATE/"manifest.json").read_text())
clients=[workflows.School(number,manifest["password"]) for number in range(1,11)]
for client in clients: client.login()
run=str(time.time_ns())
started=time.perf_counter()
errors=[]


def mixed(index):
    client=clients[index%10]
    key=f"stress-{run}-{index}"
    mode=(index//10)%4
    if mode==0:
        return client.call(key,"POST","/api/search/students",{"Query":"C6A01"},kind="stress",resume=False,check=lambda result:result["total_count"]==1 and result["data"][0]["Stud_Name"].startswith(f"QA{client.number:02d}"))
    if mode==1:
        return client.call(key,"GET","/api/feepayment/summary?stud_id=C6A01&academic_year=2026-27",kind="stress",resume=False,check=lambda result:result["student"]["name"].startswith(f"QA{client.number:02d}"))
    if mode==2:
        return client.call(key,"GET","/api/feepayment/transactions-list?stud_id=C6A01&academic_year=2026-27",kind="stress",resume=False,check=lambda result:len(result["transactions"])==1)
    return client.call(key,"POST","/api/progress-report/generate",{"course":"Class 6","section":"A","stud_id":"C6A02","academic_year":"2026-27","exams":["Midterm QA"]},kind="stress",resume=False,check=lambda result:result["student"]["name"].startswith(f"QA{client.number:02d}") and result["attendance"]["total_present_days"]==2)


with ThreadPoolExecutor(max_workers=32) as pool:
    futures=[pool.submit(mixed,index) for index in range(1000)]
    for future in as_completed(futures):
        try: future.result()
        except Exception as error: errors.append(str(error))
mixed_seconds=round(time.perf_counter()-started,2)
print(f"Mixed load: 1000 requests, 32 concurrent clients, {len(errors)} failures, {mixed_seconds}s",flush=True)

race_results=[]
for client in clients:
    summary=client.call(f"race-before-{run}","GET","/api/feepayment/summary?stud_id=C6A11&academic_year=2026-27",kind="verification",resume=False)
    before=next(row["Balance"] for row in summary["fee_data"] if row["FeeType"]=="Term 1")
    def pay(index):
        return client.call(f"race-{run}-{index}","POST","/api/feepayment/process-payment",{"stud_id":"C6A11","course":"Class 6","section":"A","academic_year":"2026-27","date":"2026-11-05","time":"11:00:00","paid_by":"QA race test","payment_mode":"Cash","details":"Concurrent synthetic QA payment","fine_amount":0,"fine_type":"","payments":[{"fee_type":"Term 1","amount":1000}]},kind="race",expected=(200,400),resume=False)
    with ThreadPoolExecutor(max_workers=12) as pool:
        futures=[pool.submit(pay,index) for index in range(12)]
        for future in as_completed(futures):
            try: future.result()
            except Exception as error: errors.append(str(error))
    after=client.call(f"race-after-{run}","GET","/api/feepayment/summary?stud_id=C6A11&academic_year=2026-27",kind="verification",resume=False)
    fee=next(row for row in after["fee_data"] if row["FeeType"]=="Term 1")
    race_results.append({"school":client.number,"before_balance":before,"after_balance":fee["Balance"],"total_paid":fee["Paid"]})
    if fee["Balance"]!=max(0,before-12000) or fee["Paid"]>9000:
        errors.append(f"School {client.number}: concurrent payment balance incorrect")
    print(f"School {client.number:02d}: payment race reconciled; remaining Term 1 balance {fee['Balance']}",flush=True)

# Valid signed sessions from a different institute must fail every route before DB access.
for index,client in enumerate(clients):
    own_cookie=client.cookie
    client.cookie=clients[(index+1)%10].cookie
    try:
        for method,path,body in [("POST","/api/search/students",{"Query":"C6A01"}),("GET","/api/feepayment/summary?stud_id=C6A01",None),("GET","/api/feepayment/transactions-list?stud_id=C6A01",None),("GET","/api/student-attendance/meta",None),("GET","/api/marks/list?course=Class%206&section=A&exam=Midterm%20QA",None),("POST","/api/progress-report/generate",{"course":"Class 6","section":"A","stud_id":"C6A02","academic_year":"2026-27"})]:
            client.call(f"isolation-{run}-{path}",method,path,body,kind="isolation",expected=403,resume=False)
    finally:
        client.cookie=own_cookie

config=workflows.setup.configure()
db_checks=[]
for school in manifest["schools"]:
    connection=workflows.setup.database.mysql.connector.connect(**{**{key:config[key] for key in ("host","port","user","password")},"database":school["tenant_id"]})
    try:
        cursor=connection.cursor(dictionary=True)
        cursor.execute("SELECT COUNT(*) AS students, COUNT(DISTINCT Course) AS classes FROM studfulldetails")
        record=cursor.fetchone()
        cursor.execute("SELECT Course,Section,COUNT(*) AS students FROM studfulldetails GROUP BY Course,Section")
        record["sections"]=cursor.fetchall()
        cursor.execute("SELECT COUNT(*) AS transactions,COUNT(DISTINCT Fee_Reciept_No) AS receipts,SUM(Amount_Paid) AS paid FROM fees_feestransactions")
        record["fees"]=cursor.fetchone()
        record["tenant_id"]=school["tenant_id"]
        db_checks.append(record)
        if record["students"]!=66 or record["classes"]!=3 or len(record["sections"])!=6 or any(row["students"]!=11 for row in record["sections"]):
            errors.append("Student/class/section reconciliation failed: "+school["tenant_id"])
        if record["fees"]["transactions"]!=74 or record["fees"]["receipts"]!=74 or float(record["fees"]["paid"])!=74000:
            errors.append("Payment/receipt reconciliation failed: "+school["tenant_id"])
    finally:
        connection.close()

events=[json.loads(line) for line in workflows.LEDGER.read_text().splitlines()]
latencies=sorted(entry["ms"] for entry in events if entry["kind"]=="stress" and run in entry["key"])
result={"run":run,"mixed_requests":1000,"concurrency":32,"mixed_seconds":mixed_seconds,"p50_ms":latencies[len(latencies)//2],"p95_ms":latencies[int(len(latencies)*.95)],"payment_races":race_results,"database_checks":db_checks,"errors":errors}
(STATE/"stress-result.json").write_text(json.dumps(result,indent=2,default=str)+"\n")
print(json.dumps({key:value for key,value in result.items() if key not in {"database_checks","payment_races"}}),flush=True)
if errors: raise SystemExit(1)
