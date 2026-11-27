# BestSchool SMS 2.3 (version code 14)

Student selection is independent of SMS contact eligibility. Select all operates on
all matching students, including those who need contact correction. The footer
separates selected students, SMS-ready contacts and contacts needing attention.
SMS review still excludes invalid contacts; selecting a student never sends SMS.

Call Parent opens the Android dialer with the full stored phone number, preserving
local/trunk prefixes rather than applying international SMS validation. Missing,
masked or malformed contacts offer correction. Opening the dialer does not place
a call and does not require CALL_PHONE. Contact displays show the complete number;
existing discreet-mode controls still hide contacts where enabled.

Class and section selectors have clickable value areas and current accessibility
labels. Section options combine school configuration and loaded roster sections.

Validation on connected OnePlus CPH2717:
- Master selection: 10 selected, clear to zero, restore 10; individual toggle to 9.
- Section B: three matching students; All sections: six for the test class.
- All classes: all 106 selected. Searching six test students and clearing/restoring
  that subset changes total selection from 106 to 100 and back to 106.
- Call Parent: native dialer contains the full approved test number; no call placed.
- 73 JVM tests pass, Android lint has zero errors, debug APK builds, and no fatal
  crash appears for the final app process. No SMS was sent during this walkthrough.

Reviewer login credentials and the production contact backup stay outside Git.
Existing Play signing and restricted-permission release requirements still apply.
