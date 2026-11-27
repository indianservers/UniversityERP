import {test} from 'node:test';
import assert from 'node:assert/strict';
import {modelFeatures,trainingWindows,trainAnomalyModel} from './browser-insights-model.mjs';
import * as tf from '@tensorflow/tfjs';
const student=(id,values)=>({id,history:values.map(percentage=>({percentage,totalMax:100,result:'Pass'}))});
test('features exclude incomplete history and preserve zero',()=>{
    assert.equal(modelFeatures(student(1,[80]),'academic'),null);
    const s=student(1,[80,0]);s.history.push({percentage:99,totalMax:100,result:'Incomplete'});
    assert.deepEqual(modelFeatures(s,'academic'),[0,.4,.09999999999999998,.4]);
    assert.equal(modelFeatures({months:{a:{working:10,present:10,recorded:false},b:{working:10,present:5}}},'attendance','month_wise'),null);
});
test('insufficient data does not load TensorFlow or fabricate a trained model',async()=>{
    const result=await trainAnomalyModel([], [student(1,[50,60])],'academic',undefined,()=>{throw Error('must not load');});
    assert.equal(result.state,'insufficient');assert.equal(result.samples,1);
});
test('genuine fit improves held-out error, predicts and disposes all tensors',async()=>{
    const students=Array.from({length:60},(_,i)=>student(String(i),[40+i%50,45+i%45,50+i%40]));
    const before=tf.memory().numTensors;
    const result=await trainAnomalyModel(students,students,'academic',undefined,async()=>tf);
    assert.equal(result.state,'trained');assert.ok(result.validationLoss<result.initialLoss);
    assert.equal(result.training,48);assert.equal(result.validation,12);assert.equal(result.scores.length,60);
    assert.equal(tf.memory().numTensors,before);
});
test('attendance model trains on separate students without mixing period/day denominators',async()=>{
    const students=Array.from({length:30},(_,i)=>({Stud_Id:String(i),months:Object.fromEntries([0,1,2].map(m=>[`2026-0${m+6}`,{working:20,present:15+i%6,absent:5-i%6,working_periods:100,eligible_absent_period_marks:10+i%30}]))}));
    const result=await trainAnomalyModel(students,students,'attendance','month_wise',async()=>tf);
    assert.equal(result.state,'trained');assert.equal(result.training,24);assert.equal(result.validation,6);
    assert.ok(result.validationLoss<result.initialLoss);assert.equal(result.scores.length,30);
});

const withSubjects = (id,examCount=3,subjectCount=6) => ({id:String(id),history:Array.from({length:examCount},(_,e)=>({
    exam:`Exam ${e}`,percentage:50+id%30+e%10,totalMax:100,result:'Pass',
    papers:Array.from({length:subjectCount},(_,p)=>({name:`Subject ${p}`,score:40+id%25+e%10+p%10,max:100,status:'Pass'})),
}))});
test('uses recorded subject histories to expand 20 windows to 140 without inflating student count',async()=>{
    const cohort=Array.from({length:10},(_,i)=>withSubjects(i));
    const result=await trainAnomalyModel(cohort,cohort,'academic',undefined,async()=>tf);
    assert.equal(result.state,'trained');assert.equal(result.samples,140);assert.equal(result.subjectSamples,120);
    assert.equal(result.training,8);assert.equal(result.validation,2);
    assert.equal(result.trainingWindows,112);assert.equal(result.validationWindows,28);
    assert.ok(result.validationLoss<result.initialLoss);
});
test('does not treat duplicate exams, absent, exempt, missing or invalid subject marks as extra observations',()=>{
    const s=withSubjects(1);
    s.history.push(s.history.at(-1));
    assert.equal(trainingWindows(s,'academic').length,14);
    for(const row of s.history){row.papers[0].score='AB';row.papers[0].status='Absent';row.papers[1].score=null;row.papers[1].status='Exempt';row.papers[2].score=101;}
    const windows=trainingWindows(s,'academic');
    assert.equal(windows.filter(w=>w.source==='subject').length,6);
    assert.ok(windows.every(w=>w.features.every(Number.isFinite)));
});
test('uses more long-history prefixes while bounding per-device training work',()=>{
    assert.equal(trainingWindows(student(1,[40,45,50,55,60,65]),'academic').length,5);
    assert.equal(trainingWindows(withSubjects(1,100,30),'academic').length,32);
    const attendance={months:Object.fromEntries(Array.from({length:12},(_,i)=>[`2026-${String(i+1).padStart(2,'0')}`,{working:20,present:15,absent:5}]))};
    assert.equal(trainingWindows(attendance,'attendance','month_wise').length,8);
});
