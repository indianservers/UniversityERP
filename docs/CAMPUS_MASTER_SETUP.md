# Library and Hostel master setup

## Where to manage the data

Administration now has two facilities sections:

- **Library — Books & Racks:** rack CRUD, book-title CRUD and physical-copy registration/edit/archive. Book titles and racks are loaded into copy-form comboboxes. Each physical copy has its own accession and must have a rack. Referenced records and copies on loan cannot be removed.
- **Hostel — Rooms & Beds:** room configuration and individual bed creation, blocking/unblocking and removal. A room is created with its first bed or bed list; the separate Add bed form adds more beds to that room. Occupied beds cannot be blocked or removed. The last bed must be retained or the empty room deleted instead.

Direct links are Administration.html?tab=library-tab and Administration.html?tab=hostel-tab. These settings use the same Library and Hostel APIs and records as the operational modules. The old Library rack-number/row-number cards no longer appear as a competing setup system. Legacy data has not been silently imported, overwritten or deleted.

## Mandatory module setup guides

Both operational modules and their Administration sections show a saved-data setup checklist. It opens automatically while incomplete and remains available after completion.

Library requires at least one rack, one book title and one physical book copy. Keeping a copy available for lending is marked Important; all copies can legitimately be on loan. Physical-copy forms require a rack, and the server validates it.

Hostel requires at least one configured room and one bed. Keeping a non-blocked bed is marked Important. Legacy occupants without a configured room do not satisfy the room/bed setup requirements or produce invented vacancy.

These requirements belong to their respective modules. They do not lock unrelated student, attendance or finance functions when a school does not use Library or Hostel.

## Loaded choices and inline creation

- Hostel allocation uses cascading Hostel → Block → Room → Bed comboboxes. Block is selected automatically when the hostel has only one block. Occupied and blocked beds are disabled for new allocation. An existing occupant can retain their current bed while editing their profile.
- Add room and Add bed are available beside allocation choices, in the Hostel setup guide and on the Rooms page. Saving a master refreshes the choices and selects the new room/bed; allocation itself still requires Save Hostel Profile.
- Library lending loads saved book titles and available accessions into comboboxes, while retaining accession/name search as an alternative.
- Add new book and Add book copy work on the lending page. Physical-copy forms can add a new title or rack without leaving the form. Nested creation retains the entered accession and selects the newly saved title/rack.
- Master choices load every API page rather than stopping at the first 50 or 200 records. Settings lists provide a filter for names, codes and accessions.

## One student register

There is no new student identity table or student import in this change.

- `studfulldetails` remains the student master. Student name, class, section and contact information are read from it.
- `studfulldetails.Hostler` remains the hostel/not-hostel flag. Saving an active hostel profile sets it to 1; inactive/day-scholar status sets it to 0 in the same transaction.
- `hostel_profiles` stores only hostel-specific fields, keyed by the existing student's `stud_id`: allocation, dates, warden, mess plan, guardian/emergency and medical notes. Its primary key prevents multiple profiles for one student.
- Hostel operational registers and `library_v2_loans` reference the existing student ID. Library and Hostel pickers do not create new students.
- Room/bed master changes do not touch student identity records. Bed additions are atomic and preserve concurrent additions; blocking/removal checks current occupants on the server.

No additional database migration is needed beyond the previously supplied Hostel/Library migration. The new individual-bed endpoints mutate the existing room registry, and Administration uses existing rack/title/copy tables.

## Verification on 6 November 2026

Chrome checks used synthetic QA schools only:

1. Created a room and an individual bed in Administration; blocked the bed and verified its disabled state in Hostel allocation.
2. Added another bed directly from the allocation page and verified that the saved master appeared in the combobox.
3. Allocated existing student C6A03 using the saved Hostel/Room/Bed choices. The existing main student row's Hostler flag became 1.
4. Created a rack, book title and physical copy from Administration, then selected that book/accession on the Library lending page and issued it to the existing student.
5. Added a book title and rack from inside a physical-copy form. The entered accession survived both nested dialogs, and the resulting copy was selected on the lending page.
6. On QA School 02, verified the Library guide at 0/3, 1/3, 2/3 and 3/3 as its first rack, title and copy were saved.
7. On the same school's empty Hostel module, verified 0/2 before setup and 2/2 after creating its first room with one bed. The new hostel and bed were selected automatically.

Automated checks passed:

- 30 dedicated master API checks, including concurrent bed additions, duplicate-label rejection, occupied-bed protection, last-bed protection, required-rack validation, shared references and stable student count.
- 295 existing Hostel/Library integration checks.
- 38 backend tests, including school setup readiness, and 11 frontend/controller/setup-guide tests.
- Production build and UTF-8 checks.

The primary QA school's student count remained 95 before and after the master/allocation API checks. Browser evidence is saved in artifacts/campus-master-browser-evidence.json and the setup-guide screenshots. API evidence is in artifacts/campus-masters-api-evidence.json. Changes are local; no production deployment was performed.
