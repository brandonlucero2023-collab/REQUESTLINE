'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {policyConfig,renderPolicy}=require('../privacy-policy');
const config={REQUESTDROP_PRIVACY_ENABLED:'true',REQUESTDROP_ACCOUNT_DELETION_INTAKE_ENABLED:'true',REQUESTDROP_PRIVACY_CONTACT_EMAIL:'privacy@example.test',REQUESTDROP_PRIVACY_PUBLISHER:'REQUESTDROP',REQUESTDROP_PRIVACY_EFFECTIVE_DATE:'2026-12-22'};
test('privacy policy is not published without deliberate configuration and available erasure',()=>{
 assert.equal(renderPolicy({}),null);
 for(const [key,value] of [['REQUESTDROP_PRIVACY_ENABLED','false'],['REQUESTDROP_ACCOUNT_DELETION_INTAKE_ENABLED','false'],['REQUESTDROP_PRIVACY_CONTACT_EMAIL','invalid@example.test?subject=injected'],['REQUESTDROP_PRIVACY_PUBLISHER','<script>'],['REQUESTDROP_PRIVACY_EFFECTIVE_DATE','2026-02-31']])assert.equal(policyConfig({...config,[key]:value}),null,key);
});
test('privacy text is accessible without login and safely renders the configured publisher/contact/date',()=>{
 const html=renderPolicy({...config,REQUESTDROP_PRIVACY_PUBLISHER:'REQUESTDROP & Co.'});
 assert.match(html,/REQUESTDROP &amp; Co\./);
 assert.match(html,/mailto:privacy@example.test/);assert.match(html,/2026-12-22/);assert.match(html,/href="\/account-deletion"/);
 assert.match(html,/Payment information/);assert.match(html,/Retention, deletion and security/);assert.doesNotMatch(html,/\{\{\w+\}\}/);
});
