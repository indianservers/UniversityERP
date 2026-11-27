INSTITUTION_PROFILES = {
    "school": ("school", None, None),
    "affiliated_degree": ("college", "degree", "affiliated"),
    "affiliated_engineering": ("college", "engineering", "affiliated"),
    "autonomous_degree": ("college", "degree", "autonomous"),
    "autonomous_engineering": ("college", "engineering", "autonomous"),
}

def institution_profile(value):
    return value if value in INSTITUTION_PROFILES else "school"
