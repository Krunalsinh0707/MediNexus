import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  canSubmitLaboratoryAction,laboratoryError,laboratoryResultPayload,laboratoryTransitionPayload,
} from './laboratoryUi.js';

test('laboratory errors preserve permission conflict and readiness meaning',()=>{
  assert.match(laboratoryError({response:{status:403}}).message,/active laboratory assignment/i);
  assert.equal(laboratoryError({response:{status:409,data:{detail:'Reload'}}}).conflict,true);
  assert.match(laboratoryError({response:{status:503,data:{detail:'Laboratory storage is not installed'}}}).message,/not installed/i);
});
test('specimen collection and rejection require explicit fields',()=>{
  assert.equal(canSubmitLaboratoryAction('COLLECTED',{specimen_identifier:'S1'}),false);
  assert.equal(canSubmitLaboratoryAction('COLLECTED',{specimen_identifier:'S1',specimen_type:'Blood'}),true);
  assert.equal(canSubmitLaboratoryAction('SPECIMEN_REJECTED',{reason:' '}),false);
  assert.deepEqual(laboratoryTransitionPayload({version:3},'COLLECTED',{specimen_identifier:' S1 ',specimen_type:' Blood '}),{
    expected_version:3,status:'COLLECTED',specimen_identifier:'S1',specimen_type:'Blood',
  });
});
test('result payload excludes actor abnormality and reference range fields',()=>{
  const payload=laboratoryResultPayload({version:5},{specimen_id:'71',test_identifier:' HGB ',test_name:' Haemoglobin ',result_value:' 12.1 ',result_unit:' g/dL ',correction_reason:' '});
  assert.deepEqual(payload,{expected_workflow_version:5,specimen_id:71,test_identifier:'HGB',test_name:'Haemoglobin',result_value:'12.1',result_unit:'g/dL',correction_reason:null});
  assert.equal('entered_by_user_id' in payload,false); assert.equal('abnormality_flag' in payload,false);
});
test('laboratory workspace status filter preserves canonical API enum values',()=>{
  const source=readFileSync(new URL('./laboratory/LaboratoryWorkspace.jsx',import.meta.url),'utf8');
  assert.match(source,/<option key=\{v\} value=\{v\}>\{v\.replaceAll\('_',' '\)\}<\/option>/);
});
