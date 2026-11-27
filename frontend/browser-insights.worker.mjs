import {academicWarnings, attendanceWarnings} from './browser-insights-domain.mjs';
import {trainAnomalyModel} from './browser-insights-model.mjs';
self.onmessage = async ({data}) => {
    try {
        const rows = data.kind === 'academic' ? academicWarnings(data.students) : attendanceWarnings(data.students, data.mode);
        let model;
        try { model=await trainAnomalyModel(data.students,data.trainingStudents || data.students,data.kind,data.mode); }
        catch { model={state:'unavailable',message:'TensorFlow training is unavailable on this device. Rule-based guidance remains available.'}; }
        for (const score of model.scores || []) {
            if (!score.unusual) continue;
            let row=rows.find(r=>String(r.id)===score.id);
            if (!row) {
                const student=data.students.find(s=>String(data.kind==='academic'?s.id:s.Stud_Id)===score.id);
                row={id:score.id,name:data.kind==='academic'?student.name:student.Stud_Name,level:'Review',reasons:[]};rows.push(row);
            }
            row.reasons.push(`TensorFlow model: unusual history compared with the loaded cohort (reconstruction error ${score.error.toFixed(4)}). This may reflect improvement or decline; review the recorded history before taking action.`);
        }
        self.postMessage({rows,model});
    } catch {
        self.postMessage({error:true});
    }
};
