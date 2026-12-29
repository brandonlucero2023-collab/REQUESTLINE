const {test}=require('node:test');const a=require('node:assert/strict');const {songKey,matchesActiveSong}=require('../request-dedup');
test('normalize accents, spacing and punctuation; do not collapse distinct artists or remixes',()=>{
 a.equal(songKey('  BÉBÉ  ','Artist!'),songKey('bebe','artist'));
 a.notEqual(songKey('Song','Artist A'),songKey('Song','Artist B'));
 a.notEqual(songKey('Song (Remix)','Artist'),songKey('Song','Artist'));
});
test('only current pending/accepted songs from this DJ and compatible set are matches',()=>{
 const now=100000000;const base={djId:'djA',kind:'song',song:'Song',artist:'Artist',created:now-100,status:'pending',venueSet:'v'};
 const requests=[base,{...base,djId:'djB'},{...base,status:'played'},{...base,status:'skipped'},{...base,created:now-5*3600000},{...base,venueSet:'other'},{...base,status:'accepted'},{...base,kind:'birthday'}];
 a.equal(matchesActiveSong(requests,'djA',base,now).length,2);
});
