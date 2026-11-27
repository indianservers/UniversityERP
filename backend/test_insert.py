"""Manual local insert probe; never connect during test discovery."""
import os
import database

def main():
    if os.getenv("ERP_TEST_DB") != "1":
        raise RuntimeError("Set ERP_TEST_DB=1 and point ERP_DB_DATABASE at a disposable local QA database")
    config = database.refresh_db_config()
    if config.get("host") not in {"127.0.0.1", "localhost"} or not str(config.get("database", "")).startswith("qa_"):
        raise RuntimeError("Manual probe requires a named local qa_ database")
    conn = database.get_db_connection()
    cursor = conn.cursor()
    try:
        # Emulate AdminRouter.py logic for 'courses'
        schema = {
            "table": "primarydata_courses",
            "id_col": "ID",
            "fields": ["Course", "Show"],
            "auto_max_id": True
        }
        data = {"Course": "CourseX"}
        table = schema["table"]

        cols = schema["fields"].copy()
        vals = [data.get(c) for c in cols]

        cursor.execute(f"SELECT MAX({schema['id_col']}) FROM {table}")
        max_id_res = cursor.fetchone()
        next_id = (max_id_res[0] or 0) + 1

        cols.insert(0, schema["id_col"])
        vals.insert(0, next_id)

        if "Show" in cols:
            idx = cols.index("Show")
            vals[idx] = 1

        cursor.execute("SELECT MAX(ID) FROM exams_pd_total_papers")
        max_tp_res = cursor.fetchone()
        next_tp_id = (max_tp_res[0] or 0) + 1
        tp_sql = "INSERT INTO exams_pd_total_papers (ID, Course, `Total_Papers`) VALUES (%s, %s, %s)"
        cursor.execute(tp_sql, (next_tp_id, data.get("Course"), 0))

        placeholders = ", ".join(["%s"] * len(cols))
        col_str = ", ".join([f"`{c}`" for c in cols])
        sql = f"INSERT INTO {table} ({col_str}) VALUES ({placeholders})"

        print("SQL:", sql)
        print("Vals:", tuple(vals))

        cursor.execute(sql, tuple(vals))
        conn.commit()
        print("Success")
    except Exception as e:
        import traceback
        traceback.print_exc()
    finally:
        conn.close()

if __name__ == "__main__":
    main()
