# COE operating cases

These 30 cases extend the first set of exam-office scenarios. They are written as acceptance checks for the standalone COE workspace. The examples use the local demo institute, `COE_COLLEGE`. Cases that need additional scripts, another evaluator, or a second browser session describe the input to prepare. They do not depend on production student data.

## Access and dashboard

1. **Wrong portal.** Sign in to the COE entry point with valid ERP administrator credentials. The COE endpoint rejects the login before issuing a COE session.
2. **Signed-out workspace link.** Open COE directly in a fresh browser. It redirects to COE sign-in. A valid COE account opens the workspace for its role.
3. **Shift handover.** A controller signs out from a shared workstation. The sign-in screen returns and subsequent COE reads require authentication.
4. **Switch academic years.** Choose another year on the controller dashboard. Only papers for that year are offered, and an empty year shows an empty state.
5. **Two papers with the same subject code.** Switch from Direct Paper to Semester Final on the dashboard. Scan and evaluation data reload for the selected offering.
6. **Find an unprepared paper.** Filter Paper preparation to Awaiting setup, then search by subject code. Follow the paper link to open its roster.

## Scan intake

7. **An afternoon centre opens a batch.** A scanner creates the batch from a second session. The controller or scanner sees it appear in Live scan intake on the next successful refresh.
8. **Triage the approval queue.** Select Awaiting approval. Draft, approved, and returned batches are excluded while the filter stays selected across refreshes.
9. **Find a previously returned batch.** Select Returned to find the batch, then open it in the operational work area to see the return note.
10. **Check intake before a handoff.** Compare batch script counts and the summary of missing scripts and absences for the selected paper.
11. **Keep student lookup work during refresh.** Type part of a student ID into Registered student lookup. The live panel refreshes separately and preserves the text.
12. **Verify a script before sending it to evaluation.** Match the PDF to a candidate and verify it, then submit the batch for approval. Evaluation waits for an approved batch.
13. **Correct an assignment without removing a batch.** Use the batch assignment control to update the evaluator or due date for selected scripts.
14. **Withdraw a script with a reason.** Record the reason when a script must leave active processing. Confirm the withdrawn script is excluded from active evaluation lists.

## Evaluation

15. **Find approved scripts without an evaluator.** Select Unassigned in the dashboard’s live evaluation queue. Open Scanning & Assignments to allocate them.
16. **Prioritize scripts due today.** Select Due today. The filter uses the workstation’s local calendar date.
17. **Chase overdue script evaluations.** Select Overdue. Completed or submitted work does not count as an overdue evaluator task.
18. **Detect submission from another room.** A faculty member submits scoring. The controller’s open Evaluation Monitor shows the new state on its next successful refresh.
19. **Keep a score sheet open during refresh.** Open an assigned script and enter question marks. List refresh leaves the score sheet alone until the evaluator returns to the queue.
20. **Resume a script returned by a reviewer.** The script shows Returned in the evaluator’s list. Open it to edit and submit it again.
21. **Find an escalated script.** Select Moderation on the dashboard, then open the score sheet in Evaluation Monitor to see the controller’s decision actions.
22. **Compare first and second marks.** Open a second evaluation that has scored answers. Compare the first and current marks question by question before deciding.
23. **Read an older script.** If the dashboard has more than 50 results, use Evaluation Monitor’s older-page control. Its live refresh stays on the selected page.
24. **Work through a brief connection failure.** Disconnect while viewing a loaded queue. It keeps the last data and reports refresh failure. Reconnect and refresh to recover.
25. **Resume after switching tabs.** Leave a queue in a background tab. Scheduled reads pause while it is hidden, and automatic refresh resumes on a later tick after returning. Refresh now is also available.

## Marks and results

26. **Reject marks above a component maximum.** Enter an out-of-range practical mark. The marks API rejects the entry instead of saving invalid marks.
27. **Prevent two people from overwriting a batch.** In two sessions, edit the same marks batch revision. The stale write is rejected and the second editor must load the latest state.
28. **Keep draft marks out of reviewer work.** Open marks review before the batch is submitted. Draft rows are withheld. After submission the reviewer can inspect the final resolved marks.
29. **Investigate who changed a paper.** Open Audit History to trace setup, duty changes, evaluation decisions, and marks transitions recorded for the offering.
30. **Reject a damaged or wrongly signed release.** Import a modified release package or one signed by an unrecognized authority. The public service rejects it and the latest accepted result stays available.

## Live queue behavior

The dashboards poll every 15 seconds after the previous request settles. Queue views show their last successful update and offer a manual refresh. Read-only queue updates run separately from scanning forms and open score sheets. Publish and transfer remain explicit staff actions.
