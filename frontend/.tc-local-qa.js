import {createTcWorkflow} from "./tc-workflow-ui.js";
const optionalFieldDefs = [
  [
    "college_name_place",
    "Name of Junior College (Place and District)",
    "input",
  ],
  ["parent_guardian_mother_name", "Father/Guardian's and Mother Name", "input"],
  ["nationality_religion", "Nationality and Religion", "input"],
  ["caste_category", "SC/ST/BC/EBC/EWS Caste and Sub-caste", "input"],
  ["dob_words", "Date of Birth in Words", "input"],
  ["mother_tongue", "Mother Tongue", "input"],
  ["medium_instruction", "Medium of Instruction", "input"],
  ["languages_part1", "First Language Part I", "input"],
  ["languages_part2", "Second Language Part II", "input"],
  ["optional_part3", "Optional Part III", "input"],
  ["date_admission", "Date of Admission", "input"],
  ["first_admitted_class_year", "Class and Year First Admitted", "input"],
  [
    "qualified_study_next_class",
    "Qualified to Study Next Class / Course",
    "input",
  ],
  [
    "eligible_university_course",
    "Declared Eligible for University Course",
    "input",
  ],
  ["scholarship", "Scholarship", "input"],
  ["scholarship_details", "Scholarship Details", "input"],
  ["concession", "Concession", "input"],
  ["concession_details", "Concession Details", "input"],
  ["identification_mark_1", "Personal Mark of Identification 1", "input"],
  ["identification_mark_2", "Personal Mark of Identification 2", "input"],
  ["checked_by", "Checked By", "input"],
  ["principal_label", "Principal Signature Label", "input"],
  ["note_text", "Note Text", "textarea"],
  ["certificate_type", "Certificate Type", "input"],
];

const fields = {
  certId: document.getElementById("tc-certificate-id"),
  studId: document.getElementById("tc-stud-id"),
  studName: document.getElementById("tc-stud-name"),
  admnNo: document.getElementById("tc-admn-no"),
  classSection: document.getElementById("tc-class-section"),
  academicYear: document.getElementById("tc-academic-year"),
  classJoined: document.getElementById("tc-class-joined"),
  classLeft: document.getElementById("tc-class-left"),
  dateLeaving: document.getElementById("tc-date-leaving"),
  applicationDate: document.getElementById("tc-application-date"),
  issueDate: document.getElementById("tc-issue-date"),
  promotion: document.getElementById("tc-promotion"),
  feesPaid: document.getElementById("tc-fees-paid"),
  conduct: document.getElementById("tc-conduct"),
  duplicate: document.getElementById("tc-duplicate"),
  originalCertId: document.getElementById("tc-original-cert-id"),
  subjects: document.getElementById("tc-subjects"),
  attendance: document.getElementById("tc-attendance"),
  abilities: document.getElementById("tc-abilities"),
  reason: document.getElementById("tc-reason"),
  remarks: document.getElementById("tc-remarks"),
  status: document.getElementById("tc-status"),
  duplicateReason: document.getElementById("tc-duplicate-reason"),
  correctionNote: document.getElementById("tc-correction-note"),
  collectedBy: document.getElementById("tc-collected-by"),
  collectedMobile: document.getElementById("tc-collected-mobile"),
  collectedRelation: document.getElementById("tc-collected-relation"),
  attachmentName: document.getElementById("tc-attachment-name"),
  attachmentNote: document.getElementById("tc-attachment-note"),
  deactivateStudent: document.getElementById("tc-deactivate-student"),
  allowFeeDue: document.getElementById("tc-allow-fee-due"),
};

function escapeHtml(raw) {
  return String(raw ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );
}

function setValue(node, raw) {
  if (!node) return;
  if (node.type === "checkbox") {
    node.checked = Boolean(raw);
    return;
  }
  node.value = raw || "";
}


const value=n=>n?.value?.trim()||""; const optionalFields={},optionalChecks={};
for(const [key,label,type] of optionalFieldDefs){const l=document.createElement('label');l.innerHTML=`<input type="checkbox" checked><strong>${label}</strong><${type==='textarea'?'textarea':'input'} id="tc-opt-${key}"></${type==='textarea'?'textarea':'input'}>`;document.getElementById('tc-optional-fields').append(l);optionalFields[key]=l.lastElementChild;optionalChecks[key]=l.firstElementChild;}
const record={certificate_id:'TC-LOCAL-QA',stud_id:'QA001',stud_name:'Sample Student',admn_no:'QA001',course:'X',section:'A',academic_year:'2026-27',status:'issued',dob:'2010-02-28',date_admission:'2020-06-01',tc_application_date:'2026-11-04',issue_date:'2026-11-05',date_of_leaving:'2026-11-05',class_joined:'V',class_left:'X',father_name:'Sample Father',mother_name:'Sample Mother',conduct:'Satisfactory',fees_paid:'YES',promotion:'YES',subjects:'English, Mathematics, Science, Social Studies',attendance:'200 / 210',reason_for_leaving:'Course completed',note_text:'Final note. All information has been verified against the school records.',checked_by:'Checked by',principal_label:'Signature and seal of Principal',print_options:{}};
const records=Array.from({length:5},(_,i)=>({...record,certificate_id:`TC-LOCAL-${i+1}`,stud_name:`Sample Student ${i+1}`,note_text:i===1?('Long note with full information retained. '.repeat(18)+'END OF LONG NOTE'):record.note_text,...(i===2?Object.fromEntries(optionalFieldDefs.filter(([k])=>!['note_text','certificate_type','date_admission','dob_words'].includes(k)).map(([k])=>[k,'Sample complete optional information'])):{}),...(i===4?{father_name:'LongFamilyName'.repeat(10),mother_name:'LongParentName'.repeat(10)}:{})}));
const state={settings:{},selectedStudent:{Course:'X',Section:'A',DOB:record.dob},savedRecord:record,bulkStudents:[],bulkRecords:records};
for(const [k,id] of Object.entries({certId:'certificate_id',studId:'stud_id',studName:'stud_name',admnNo:'admn_no',academicYear:'academic_year',classLeft:'class_left',dateLeaving:'date_of_leaving',applicationDate:'tc_application_date',issueDate:'issue_date',status:'status',feesPaid:'fees_paid',conduct:'conduct'}))setValue(fields[k],record[id]);
const profile={"school_name": "Sample Main Settings School", "logo_base64": "iVBORw0KGgoAAAANSUhEUgAAALQAAAC0CAYAAAA9zQYyAAAFHUlEQVR4nO3dXU4jWRBEYbvFPmot7IClsgPWkitxqx8sWQ029XPrZmTk+R7nYYTKh1BiZsz1drtdABd/sr8AYCSChhWChhWChpW37C/AwfL+Oewn6/j6uI76d3V05V2OnHC3IvR1CFow3rWI/DuCLhTwb4JzpXfQDhE/E03jbhe0c8TPdIq7TdAdQ+4Ytn3QhNwrbMugibhv3FZBE/J+LmHb/OqbmHl+FgtNyONF4bUuGzQhny8Khl3y5CBmnrPFQhNyniiy1mUWmph5/hYLTch6QnitpReamDUtwv8ZgWzQyg8NF9nXR+7kUH1QqHGCSC20c8zx9XFxtQi9bjILrfRQzg55ef+8OAqBpZZY6E4xv/rn1S0Cr2P6Qis8hNG2BOu41pG41KlBu8V8ZHndwo6kqNNODmL2PkOWpLFKWWinmM8I0WmtY/JSTw/aJeYZi+oSdkyMeurJQcw9z5Bl4ohNW2iHmDMDc1jrmLDUU4KuHrPSUlYPO06O+vSTg5h9v7kUe+DzoQuGc//aqq91uZOj4jorh/xMxbDjpNPjtJODmOcp+k14K7PQ1WKuGITLWsfgpW59QzuFfBfN7+vhC11hnR1DfmYpEPbIlR56QxOznijwzTuymzYnR4UX9izR6AwZdnKornPnkJ9RDXvE6THk5CDmWkL0m3xER5Ynh+oLpiRMz5DDJ4fSOhPyfkphHzk9JP6v7xGImed3eKEV1pmQPdc6dq707qCzYyZk/7BjR9QlTw5i5jkPXeisdSbkfmsdG1e6xNt2hJwvirzNJ39yELOWEH+Pf/PJMevcUH9wuExb6y1nx1v1h0X4ec++/MmR/VYdelo2dCd/QwNbrA6adUamtf2x0LBC0OgXNOcGFKzpkIWGFYJGr6A5N6Dktx5ZaFghaFghaPQJmvsZil51yULDCkHDCkHDCkGjR9D8QAhlz/pkoWGFoGGFoGGFoGGFoOEfNO9woIKfOmWhYUX2k5NUZXyqEJ8OtR4LDSsEDSsEDSsEDSsEDSsEDSsEDSsEDSsEDSsEDSsEDSsEDSsEDSsEDSsEDSsEDf+gt/xtZSDLT52y0LBC0LBC0LBC0LBC0OgRNO90QNmzPlloWCFoWCFoWCFo9AmaHwyh6FWXLDSsEDSsEDR6Bc0dDSW/9chCwwpBo1/QnB1QsKZDFhpWCBo9g+bsQKa1/bHQsHK93b79Mc6X+CuzmG3LdcBCw8rmoLmlMdPW3lhoWCFoWNkVNGcHZtjTGQsNK7uDZqVxpr19HVpoosYZjnTFyQErh4NmpTHS0Z5YaFgZEjQrDZWOhi00UUOhH04OWBkaNCuN7G6GLzRRI7MXTg5YOSVoVhpZnZy20ESNjD5OPTmIGrO74IaGldODZqUxs4cpC03UmNXBtJODqHuLCTFPv6GJuqeYFHPKD4VE3UtMjDntXQ6i7iEmx5z6th1Re4uEmNPfhyZqT5EUs8QvVojaSyTGLBG0wkOAz+soEbTKw0D9108maKWHgrqv2+ZP8J+FvxSgL4RCllxo9YcF/ddHNmjlh9ZdCL8usifH/zhB8oVwyCUWutrDdBZFnn+ZhX7EWs8TRUIut9CVH3JVUfA5l1zoR6z1eFEwZJug7wj7uMohlz45XF+MTGHy/GwW+hFr3S9k66AfEbd/xK2CviPsi3XI7YLuHHY0CLlt0F3ijkYRP2odtFvc0TTiRwRdOHAC/o6gi0ROvOsQtFjohHsMQcOKza++gX8IGlYIGhcnfwEMXpiJi0UHQgAAAABJRU5ErkJggg=="};
const wf=createTcWorkflow({state,fields,optionalFields,optionalChecks,optionalFieldDefs,escapeHtml,value,setValue,optionalValue:k=>value(optionalFields[k]),setOptionalValue:(k,v)=>setValue(optionalFields[k],v),buildPayload:()=>record,buildBulkPayload:()=>record,schoolProfile:profile,getSchoolProfileCached:async()=>profile,apiClient:{get:async()=>({data:{allow_pdf:true}})},showToast:console.log,API_BASE:'/api',executeBulkPrint:async()=>{document.body.classList.add('tc-print-bulk');window.print()},logCurrentPrint:async()=>{},switchTcTab:()=>{}});
await wf.init();wf.markClean();
const bar=document.createElement('div');bar.style='position:fixed;top:0;left:0;z-index:9999;background:white';bar.innerHTML='<button id="qa-single">QA single preview</button><button id="qa-bulk">QA bulk preview</button>';document.body.append(bar);document.getElementById('qa-single').onclick=()=>wf.openOutput();document.getElementById('qa-bulk').onclick=()=>wf.openOutput(true);
