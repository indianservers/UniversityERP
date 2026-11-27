"""Manual marks probe; importing this module must not query a database."""

if __name__ == "__main__":
    from ExamsMarksRouter import get_marks_list
    print(get_marks_list("I Class", "A", "FA1", "", {"role": "admin"}))
