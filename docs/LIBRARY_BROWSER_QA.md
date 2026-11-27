# Library end-to-end verification — 6 November 2026

## Delivered changes

Book titles retain title, multiple author names, ISBN, publisher, category, edition and description, plus publication year, volume, language and page count. Library and Administration use the same tenant-local catalog. Blank year/page values remain optional; supplied values must be positive whole numbers (year 1–9999, pages 1–100000). Existing catalog rows are preserved.

Catalog search covers bibliographic fields; physical-copy search also covers rack and accession. ISBN matches with or without spaces/hyphens. Physical-copy search includes edition. The catalog shows year, volume, language and page count. Startup controls remain inactive until initialization completes. CSV download URLs remain alive long enough for the browser to start the download.

## Test environment and scope

Tests ran against guarded synthetic local school tenants on port 8013 and Chrome frontend port 5175. No production tenant was used. Main student identities are reused; Library never creates a student identity table. Browser fixtures use QA School 02; API fixtures use QA School 01. The test policy is restored in finally. Synthetic catalog fixtures remain for inspection.

106 browser checks passed across catalog creation/editing, field validation and persistence, multilingual metadata, metadata searches, physical-copy registration/editing, borrower lookup/pagination, issue/receipt, renewal, damaged/lost returns, repair/recovery, archive/restore, shared Administration edits, report export and policy validation. Search variants and individual field assertions are listed separately; this is not a claim of 106 independent business workflows.

169 named Library API checks passed, including permanent deletion of an unused title, deletion guards for referenced titles/racks, duplicate accession/rack rejection, concurrent issue, idempotent requests/returns/renewals, limits, negative inputs, pagination and restoration. Permanent deletion was verified through the API; browser archive is recoverable through copy editing.

Additional regression: existing combined Hostel/Library suite 295 checks; backend targeted suite 38 tests; frontend suite 11 tests; frontend production build passed. CSV download parsed successfully: two distinct returned loans for BROWSER-ATLAS-001 and the expected student. These regression counts are separate from the Library-specific scenario counts.

## Production migration

Run backend/migrations/20261106_hostel_library.sql first for installations without the upgraded tables, then backend/migrations/20261106_library_metadata.sql for every tenant. The metadata migration is rerunnable and adds nullable/empty fields without replacing existing rows. Production-safe mode does not auto-migrate. Development QA bootstrap adds missing metadata columns under a process lock. No production deployment was performed.

Advanced reservations, fines/waivers, automated reminders and MARC/import remain future work as documented in LIBRARY_IMPLEMENTATION_PLAN.md.

## Browser evidence

1. PASS — Empty title blocked by browser
2. PASS — Create title with full metadata
3. PASS — Metadata persists: authors
4. PASS — Metadata persists: isbn
5. PASS — Metadata persists: publication_year
6. PASS — Metadata persists: volume
7. PASS — Metadata persists: language
8. PASS — Metadata persists: pages
9. PASS — Metadata persists: edition
10. PASS — Metadata persists: publisher
11. PASS — Metadata persists: category
12. PASS — Metadata persists: description
13. PASS — Zero publication year prevented
14. PASS — Zero pages prevented
15. PASS — Edit year and pages updates catalog
16. PASS — Title search: Browser Atlas
17. PASS — Title search: Raman
18. PASS — Title search: Curie
19. PASS — Title search: 978-0-306-40615-7
20. PASS — Title search: Discovery Press
21. PASS — Title search: Reference Science
22. PASS — Title search: Third edition
23. PASS — Title search: 2025
24. PASS — Title search: II
25. PASS — Title search: English
26. PASS — Title search: తెలుగు
27. PASS — Title search: `  Browser Atlas  `
28. PASS — Title search: browser atlas
29. PASS — No-match title search displays empty state
30. PASS — Empty accession prevented
31. PASS — Rack selection required
32. PASS — Negative purchase price prevented
33. PASS — Register physical accession
34. PASS — New physical copy is available
35. PASS — Copy search: Browser Atlas
36. PASS — Copy search: Raman
37. PASS — Copy search: Curie
38. PASS — Copy search: 978-0-306-40615-7
39. PASS — Copy search: Discovery Press
40. PASS — Copy search: Reference Science
41. PASS — Copy search: 2025
42. PASS — Copy search: II
43. PASS — Copy search: English
44. PASS — Copy search: తెలుగు
45. PASS — Copy search: FIRST-RACK
46. PASS — Copy search: BROWSER-ATLAS-001
47. PASS — Copy search: browser-atlas-001
48. PASS — Available filter includes available copy
49. PASS — Purchase price persists numerically
50. PASS — Damaged copy cannot be marked available
51. PASS — Failed save retains accession
52. PASS — Copy condition edit persists
53. PASS — Cannot issue without borrower
54. PASS — Missing borrower gives empty result
55. PASS — Existing master student results load
56. PASS — Borrower pagination next page
57. PASS — Borrower and copy enable issue
58. PASS — Lending receipt names selected student
59. PASS — Lending receipt names physical accession
60. PASS — Receipt records on-loan status
61. PASS — Successful issue clears copy selection
62. PASS — Lent accession removed from available combo
63. PASS — Lent accession absent from issue search
64. PASS — Loan register shows issued accession
65. PASS — Renew dialog shows current due date
66. PASS — Renewal updates count and due date
67. PASS — Damaged return removes active loan
68. PASS — Returned filter shows loan history
69. PASS — Returned loan has no renew control
70. PASS — Returned loan has no return control
71. PASS — Receipt retains damaged return condition
72. PASS — Damaged status filter includes returned copy
73. PASS — Damaged copy offers no Issue button
74. PASS — Repaired copy leaves damaged filter
75. PASS — Repaired copy available for reissue
76. PASS — Reader selection retained for next circulation
77. PASS — Returned copy can be reissued
78. PASS — Lost return closes active loan
79. PASS — Lost filter shows missing copy
80. PASS — Lost copy cannot be issued through UI
81. PASS — Lost state persists when editing
82. PASS — Found lost copy may be restored
83. PASS — Archived copy removed from available collection
84. PASS — Archive filter retrieves archived book
85. PASS — Archived copy offers no Issue action
86. PASS — Archived accession can be restored without recreation
87. PASS — Rack code required
88. PASS — Rack name required
89. PASS — Create rack in browser
90. PASS — Edit rack location
91. PASS — Administration shares Authors metadata
92. PASS — Administration shares ISBN metadata
93. PASS — Administration shares Edition metadata
94. PASS — Administration shares Publication year metadata
95. PASS — Administration shares Volume metadata
96. PASS — Administration shares Language metadata
97. PASS — Administration shares Pages metadata
98. PASS — Edit book metadata through Administration
99. PASS — Settings changes appear in Library catalog
100. PASS — ISBN search works without printed hyphens
101. PASS — Normalized ISBN finds physical availability
102. PASS — Reversed export date range rejected
103. PASS — Export all matching loan history
104. PASS — Policy zero loan period prevented
105. PASS — Policy zero borrowing limit prevented
106. PASS — Activity register records lending actions

## API evidence

1. PASS — Read borrowing policy
2. PASS — Reject policy loan_days=0
3. PASS — Reject policy loan_days=-1
4. PASS — Reject policy loan_days=366
5. PASS — Reject policy loan_days=1.5
6. PASS — Reject policy max_loans=0
7. PASS — Reject policy max_loans=-1
8. PASS — Reject policy max_loans=101
9. PASS — Reject policy max_loans=1.5
10. PASS — Reject policy max_renewals=-1
11. PASS — Reject policy max_renewals=21
12. PASS — Reject policy max_renewals=1.5
13. PASS — Set controlled circulation policy
14. PASS — Reject invalid title title case 1
15. PASS — Reject invalid title title case 2
16. PASS — Reject invalid title title case 3
17. PASS — Reject invalid title authors case 1
18. PASS — Reject invalid title isbn case 1
19. PASS — Reject invalid title publisher case 1
20. PASS — Reject invalid title category case 1
21. PASS — Reject invalid title edition case 1
22. PASS — Reject invalid title volume case 1
23. PASS — Reject invalid title language case 1
24. PASS — Reject invalid title description case 1
25. PASS — Reject invalid title publication_year case 1
26. PASS — Reject invalid title publication_year case 2
27. PASS — Reject invalid title publication_year case 3
28. PASS — Reject invalid title publication_year case 4
29. PASS — Reject invalid title publication_year case 5
30. PASS — Reject invalid title pages case 1
31. PASS — Reject invalid title pages case 2
32. PASS — Reject invalid title pages case 3
33. PASS — Reject invalid title pages case 4
34. PASS — Reject invalid title pages case 5
35. PASS — Create full bibliographic record
36. PASS — Persist metadata title
37. PASS — Persist metadata authors
38. PASS — Persist metadata isbn
39. PASS — Persist metadata publisher
40. PASS — Persist metadata category
41. PASS — Persist metadata edition
42. PASS — Persist metadata publication_year
43. PASS — Persist metadata volume
44. PASS — Persist metadata language
45. PASS — Persist metadata pages
46. PASS — Persist metadata description
47. PASS — Catalog search by title
48. PASS — Catalog search by authors
49. PASS — Catalog search by isbn
50. PASS — Catalog search by publisher
51. PASS — Catalog search by category
52. PASS — Catalog search by edition
53. PASS — Catalog search by publication_year
54. PASS — Catalog search by volume
55. PASS — Catalog search by language
56. PASS — Update full bibliographic record
57. PASS — Updated year persists
58. PASS — Optional publication numbers may be blank
59. PASS — Delete unused title
60. PASS — Deleted title is missing
61. PASS — Reject invalid rack 60
62. PASS — Reject invalid rack 61
63. PASS — Reject invalid rack 62
64. PASS — Reject invalid rack 63
65. PASS — Create rack
66. PASS — Duplicate rack rejected
67. PASS — Update rack location
68. PASS — Rack search LIBREAL-bdddb39
69. PASS — Rack search Reference shelf
70. PASS — Rack search Floor 2
71. PASS — Reject invalid copy accession
72. PASS — Reject invalid copy accession xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
73. PASS — Reject invalid copy price -1
74. PASS — Reject invalid copy price 1.001
75. PASS — Reject invalid copy rack_id None
76. PASS — Reject invalid copy title_id 99999999
77. PASS — Reject invalid copy rack_id 99999999
78. PASS — Reject invalid copy condition_name Invalid
79. PASS — Reject invalid copy status Invalid
80. PASS — Reject invalid copy condition_name Damaged
81. PASS — Reject invalid copy condition_name Lost
82. PASS — Register distinct physical copy A
83. PASS — Register distinct physical copy B
84. PASS — Register distinct physical copy C
85. PASS — Register distinct physical copy D
86. PASS — Register distinct physical copy E
87. PASS — Duplicate accession rejected
88. PASS — Referenced rack deletion blocked
89. PASS — Title with copies deletion blocked
90. PASS — Physical copy search by title
91. PASS — Physical copy search by authors
92. PASS — Physical copy search by isbn
93. PASS — Physical copy search by publisher
94. PASS — Physical copy search by category
95. PASS — Physical copy search by edition
96. PASS — Physical copy search by volume
97. PASS — Physical copy search by language
98. PASS — Physical copy search by publication_year
99. PASS — Normalized ISBN search titles
100. PASS — Normalized ISBN search copies
101. PASS — Physical copy search by accession
102. PASS — Physical copy search by rack
103. PASS — Title pagination first page
104. PASS — Title pagination second page
105. PASS — Out of range page empty
106. PASS — Reject titles limit=0
107. PASS — Reject titles limit=201
108. PASS — Reject titles offset=-1
109. PASS — Reject copies limit=0
110. PASS — Reject copies limit=201
111. PASS — Reject copies offset=-1
112. PASS — Reject racks limit=0
113. PASS — Reject racks limit=201
114. PASS — Reject racks offset=-1
115. PASS — Reject loans limit=0
116. PASS — Reject loans limit=201
117. PASS — Reject loans offset=-1
118. PASS — Reject audit limit=0
119. PASS — Reject audit limit=201
120. PASS — Reject audit offset=-1
121. PASS — Borrowers from existing student master
122. PASS — Current loan list
123. PASS — Reject missing student
124. PASS — Reject unknown physical copy
125. PASS — Reject due date offset -1
126. PASS — Reject due date offset 366
127. PASS — Issue available copy
128. PASS — Retry issue returns same loan
129. PASS — Reject conflicting retry key
130. PASS — Reject simultaneous duplicate loan
131. PASS — On loan availability shown
132. PASS — On loan copy not available
133. PASS — On loan edit blocked
134. PASS — On loan archive blocked
135. PASS — Second loan within limit
136. PASS — Borrowing limit enforced
137. PASS — Renew loan
138. PASS — Retry renewal is idempotent
139. PASS — Renewal count remains one
140. PASS — Renewal limit enforced
141. PASS — Invalid return condition blocked
142. PASS — Return in good condition
143. PASS — Receipt has return actor and timestamp
144. PASS — Return retry succeeds
145. PASS — Retry preserves original return timestamp and condition
146. PASS — Returned loan cannot renew
147. PASS — Return worn copy
148. PASS — Worn copy remains available
149. PASS — Issue before Damaged return
150. PASS — Return Damaged copy
151. PASS — Damaged status filter
152. PASS — Damaged cannot be lent
153. PASS — Issue before Lost return
154. PASS — Return Lost copy
155. PASS — Lost status filter
156. PASS — Lost cannot be lent
157. PASS — Repair damaged copy
158. PASS — Repaired copy available
159. PASS — Archive unused copy
160. PASS — Archived hidden by default
161. PASS — Archived visible in archive filter
162. PASS — Archived cannot be lent
163. PASS — Restore archived copy
164. PASS — Concurrent issue permits exactly one borrower
165. PASS — Return concurrent-test loan
166. PASS — Issue date range reversed blocked
167. PASS — Audit contains mutation actors
168. PASS — Summary contains availability totals
169. PASS — Restore original policy
