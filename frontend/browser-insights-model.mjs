import {complete} from './marks-analysis-domain.mjs';
import {studentTotals} from './attendance-analysis-domain.mjs';

// Four bounded features; no names, IDs, protected attributes or outcome labels enter the network.
export function modelFeatures(student, kind, mode) {
    const values = kind === 'academic'
        ? (student.history || []).filter(complete).map(r=>r.percentage)
        : Object.entries(student.months || {}).sort(([a],[b])=>a.localeCompare(b)).map(([key,cell])=>studentTotals({months:{[key]:cell}},mode).percent);
    const valid = values.filter(v=>Number.isFinite(v) && v>=0 && v<=100).map(v=>v/100);
    if (valid.length < 2) return null;
    const average = valid.reduce((a,b)=>a+b,0)/valid.length;
    const spread = Math.sqrt(valid.reduce((sum,v)=>sum+(v-average)**2,0)/valid.length);
    return [valid.at(-1),average,(valid.at(-1)-valid[0]+1)/2,spread];
}

const MAX_STUDENTS = 128;
const MAX_WINDOWS_PER_STUDENT = 32;
const evenlySpaced = (values, limit) => values.length <= limit ? values : Array.from({length:limit},(_,i)=>values[Math.round(i*(values.length-1)/(limit-1))]);

// Use actual historical prefixes and subject marks, never synthetic examples or labels.
// All examples from a learner remain in one group for the train/validation split.
export function trainingWindows(student, kind, mode) {
    const windows = [];
    const addPrefixes = (items, source) => {
        // Bound long histories while retaining both early and recent observations.
        const lengths = evenlySpaced(Array.from({length:Math.max(0,items.length-1)},(_,i)=>i+2),8);
        for (const length of lengths) {
            const list=items.slice(0,length);
            const features=modelFeatures(kind==='academic'?{history:list}:{months:Object.fromEntries(list)},kind,mode);
            if(features)windows.push({features,source});
        }
    };
    if(kind==='academic') {
        // Real report rows have stable exam identities. Keep the last revision, not duplicate examples.
        const history=[...new Map((student.history || []).map((row,i)=>[row.exam ?? i,row])).values()];
        addPrefixes(history.filter(complete),'overall');
        const subjects=[...new Set(history.flatMap(r=>(r.papers || []).map(p=>p.name)))];
        const subjectWindows=[];
        for(const name of subjects) {
            const marks=history.flatMap(r=>{
                const p=(r.papers || []).find(p=>p.name===name);
                // Missing/exempt/absent papers are not observed numeric achievement scores.
                return p && ['Pass','Fail'].includes(p.status) && typeof p.score==='number' && Number.isFinite(p.score) && Number(p.max)>0 && p.score>=0 && p.score<=Number(p.max)
                    ? [{percentage:p.score/Number(p.max)*100,totalMax:p.max,result:p.status}] : [];
            });
            const start=windows.length;
            addPrefixes(marks,'subject');
            subjectWindows.push(...windows.splice(start));
        }
        windows.push(...evenlySpaced(subjectWindows,Math.max(0,MAX_WINDOWS_PER_STUDENT-windows.length)));
    } else {
        addPrefixes(Object.entries(student.months || {}).sort(([a],[b])=>a.localeCompare(b)).filter(([key,cell])=>studentTotals({months:{[key]:cell}},mode).working>0 && (mode!=='month_wise'||cell.recorded!==false)),'attendance');
    }
    return windows;
}

export async function trainAnomalyModel(students, trainingStudents, kind, mode, loadTF = ()=>import('@tensorflow/tfjs')) {
    const unique = [...new Map(trainingStudents.map(s=>[String(kind==='academic'?s.id:s.Stud_Id),s])).values()];
    const groups = unique.map(s=>trainingWindows(s,kind,mode)).filter(windows=>windows.length);
    const selected=evenlySpaced(groups,MAX_STUDENTS);
    const samples=selected.flat();
    if (selected.length < 10 || samples.length < 20) return {state:'insufficient',samples:samples.length, message:`TensorFlow model needs at least 10 students and 20 eligible history windows; ${selected.length} students and ${samples.length} windows available. Each window needs two observations. Rule-based guidance remains available.`};
    if (new Set(samples.map(v=>v.features.map(n=>n.toFixed(3)).join(','))).size < 4) return {state:'insufficient',samples:samples.length,message:'Too little variation to train a useful anomaly model. Rule-based guidance remains available.'};
    const tf = await loadTF();
    await tf.setBackend('cpu'); await tf.ready();
    const trainGroups=selected.filter((_,i)=>i%5!==0), validationGroups=selected.filter((_,i)=>i%5===0);
    const train=trainGroups.flat(), validation=validationGroups.flat();
    const model=tf.sequential({layers:[
        tf.layers.dense({inputShape:[4],units:2,activation:'tanh',kernelInitializer:tf.initializers.glorotUniform({seed:71})}),
        tf.layers.dense({units:4,activation:'sigmoid',kernelInitializer:tf.initializers.glorotUniform({seed:72})}),
    ]});
    const optimizer=tf.train.adam(0.03);
    model.compile({optimizer,loss:'meanSquaredError'});
    const xs=tf.tensor2d(train.map(w=>w.features)), held=tf.tensor2d(validation.map(w=>w.features));
    let prediction, input;
    try {
        const before=model.evaluate(held,held); const initialLoss=(await before.data())[0];before.dispose();
        let epochs=0;const started=Date.now();
        await model.fit(xs,xs,{epochs:40,batchSize:32,shuffle:false,yieldEvery:'epoch',callbacks:{onEpochEnd:async()=>{epochs++;if(Date.now()-started>2500)model.stopTraining=true;}}});
        const metric=model.evaluate(held,held);const validationLoss=(await metric.data())[0];metric.dispose();
        if (!Number.isFinite(validationLoss) || validationLoss>=initialLoss) return {state:'unavailable',message:'Local model did not improve on held-out students. Model signals are withheld; rule-based guidance remains available.'};
        const errorTensor=tf.tidy(()=>model.predict(held).sub(held).square().mean(1));
        const errors=Array.from(await errorTensor.data()).sort((a,b)=>a-b);errorTensor.dispose();
        const threshold=Math.max(0.0025,errors[Math.max(0,Math.ceil(errors.length*0.95)-1)]);
        const eligible=students.map(s=>({id:String(kind==='academic'?s.id:s.Stud_Id),features:modelFeatures(s,kind,mode)})).filter(s=>s.features);
        const scores=[];
        if (eligible.length) {
            input=tf.tensor2d(eligible.map(s=>s.features));
            prediction=tf.tidy(()=>model.predict(input).sub(input).square().mean(1));
            const values=await prediction.data();
            eligible.forEach((s,i)=>scores.push({id:s.id,error:values[i],unusual:values[i]>threshold}));
        }
        const subjectSamples=samples.filter(w=>w.source==='subject').length;
        return {state:'trained',samples:samples.length,availableStudents:groups.length,training:trainGroups.length,validation:validationGroups.length,trainingWindows:train.length,validationWindows:validation.length,subjectSamples,epochs,initialLoss,validationLoss,threshold,scores,message:`Experimental TensorFlow autoencoder trained on ${trainGroups.length} students (${train.length} history windows); validated on ${validationGroups.length} separate students (${validation.length} windows, ${epochs} epochs). ${samples.length} recorded history windows used${subjectSamples?`, including ${subjectSamples} subject-history windows`:''}${groups.length>selected.length?`; sampled from ${groups.length} eligible students`:''}. Held-out reconstruction error: ${validationLoss.toFixed(4)} (before training: ${initialLoss.toFixed(4)}). Unusual-pattern threshold: ${threshold.toFixed(4)}. This measures deviation, not failure probability or validated prediction accuracy.`};
    } finally { prediction?.dispose(); input?.dispose(); xs.dispose();held.dispose();model.dispose();optimizer.dispose(); }
}
