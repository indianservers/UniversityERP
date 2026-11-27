import {test} from 'node:test';
import assert from 'node:assert/strict';
import {journey,forecast,scenario,validPaper,cohortSummary,goalProgress} from './student-performance-domain.mjs';
const result=(exam,mark,max=100,extras=[])=>({entry:{exam},detail:{papers:[{name:'Maths',mark,max},...extras]}});
test('one, two and five exam analysis uses only supplied assessments',()=>{
    for(const n of [1,2,5]){const d=journey(Array.from({length:n},(_,i)=>result(`E${i}`,60+i*5)));assert.equal(d.exams.length,n);assert.equal(d.latest,60+(n-1)*5);assert.equal(d.delta,n===1?null:(n-1)*5);}
});
test('remove / clear selection and change student produce fresh results',()=>{
    const rows=[result('A',60),result('B',80)];assert.equal(journey(rows.slice(1)).latest,80);assert.equal(journey([]).latest,null);assert.equal(journey([result('Other student',45)]).latest,45);
});
test('different maxima normalize independently without summing assessments',()=>{const d=journey([result('A',40,50),result('B',90,100)]);assert.equal(d.average,85);assert.equal(d.delta,10);assert.equal(d.compatible,false);assert.equal(forecast(d),null);});
test('missing / absent / unpublished / exempt are excluded; zero is genuine',()=>{
    for(const p of [{mark:null},{mark:''},{mark:undefined},{mark:-1},{mark:'AB'},{mark:NaN},{mark:10,status:'Absent'},{mark:10,status:'Unpublished'},{mark:10,status:'Exempt'}])assert.equal(validPaper({max:100,...p}),false);
    assert.equal(validPaper({mark:0,max:100}),true);
    const d=journey([result('A',null),result('B',0)]);assert.equal(d.exams[0].score,null);assert.equal(d.latest,0);
});
test('different subject sets preserve missing cells and disable forecasts',()=>{const d=journey([result('A',60),result('B',70,100,[{name:'English',mark:85,max:100}]),result('C',80)]);assert.deepEqual(d.subjects[1].points,[null,85,null]);assert.equal(forecast(d),null);});
test('negative, stable and volatile journeys',()=>{assert.equal(journey([result('A',90),result('B',70)]).delta,-20);assert.equal(journey([result('A',80),result('B',80)]).volatility,0);assert.ok(journey([result('A',20),result('B',100)]).volatility>30);});
test('subject extrema, growth and review priorities',()=>{const s=journey([result('A',90),result('B',60)]).subjects[0];assert.equal(s.high,90);assert.equal(s.low,60);assert.equal(s.delta,-30);assert.equal(s.severity,'High');assert.equal(journey([result('A',40)]).subjects[0].severity,'Critical');});
test('forecast requires three compatible results, uses documented regression',()=>{assert.equal(forecast(journey([result('A',60),result('B',65)])),null);const f=forecast(journey([result('A',60),result('B',65),result('C',70)]));assert.equal(f.score,75);assert.equal(f.n,3);assert.equal(forecast(journey([result('A',90),result('B',95),result('C',100)])).score,100);});
test('scenario applies actual subject maximum, validates bounds',()=>{const e=journey([result('A',40,50,[{name:'English',mark:50,max:100}])]).exams[0];assert.equal(scenario(e,'Maths',100),100/150*100);assert.equal(scenario(e,'Maths',101),null);assert.equal(scenario(e,'Unknown',90),null);});
test('does not invent grades, rank, percentile, weights or probability',()=>{const d=journey([result('A',80)]);assert.equal(d.exams[0].grade,undefined);for(const key of ['rank','percentile','weightedAggregate','confidence'])assert.equal(d[key],undefined);});
test('partial recorded marks cannot support a forecast',()=>{const rows=[result('A',60),result('B',65),result('C',70)];rows[1].detail.incomplete=true;assert.equal(forecast(journey(rows)),null);});
const candidate=(id,mark,section='A',status='Pass',max=100)=>({stud_id:id,section,result:status,subjects:[{name:'Maths',mark,max,status}]});
test('cohort ties use competition rank and midrank percentiles',()=>{const c=cohortSummary([candidate('1',90),candidate('2',90),candidate('3',80),candidate('4',70)],'1');assert.equal(c.rank,1);assert.equal(c.percentile,75);assert.equal(cohortSummary([candidate('1',90),candidate('2',90),candidate('3',80)],'3').rank,3);});
test('cohort excludes absent, missing, exempt, changed maxima and sections',()=>{const rows=[candidate('1',80),candidate('2',90,'B'),candidate('3',null,'A','Incomplete'),candidate('4','AB','A','Absent'),candidate('5','EX','A','Exempt'),candidate('6',45,'A','Pass',50)];assert.equal(cohortSummary(rows,'1').count,2);assert.equal(cohortSummary(rows,'1','A').count,1);assert.equal(cohortSummary(rows,'3'),null);});
test('single member percentile is 50, not an invented top percentile',()=>{assert.equal(cohortSummary([candidate('1',80)],'1').percentile,50);});
test('goal evaluates the target examination, not the last selected result',()=>{const d=journey([result('Baseline',70),result('Target',90),result('Later',60)]),plan={baseline_exam:'Baseline',baseline_score:70,target_exam:'Target',overall_target:88,subject_targets:{Maths:95}};const p=goalProgress(plan,d.exams);assert.equal(p.target,90);assert.equal(p.delta,20);assert.equal(p.achieved,true);assert.equal(p.subjects[0].achieved,false);d.exams[1].incomplete=true;assert.equal(goalProgress(plan,d.exams).achieved,null);});
