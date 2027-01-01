import test from 'node:test';
import assert from 'node:assert/strict';
import {resultLookup} from '../app/result-search.mjs';
const now=Date.parse('2027-01-01T10:00:00Z'),date='2027-01-01',make=(venue='取手',status='結果待ち',close='2027-01-01T06:00:00Z')=>({id:date+'|'+venue+'|1',date,venue,round:1,status,close});
for(const [sport,venue,domain] of [['keirin','取手','keirin.jp'],['fune','桐生','boatrace.jp'],['auto','川口（2回目）','autorace.jp'],['keiba','中山','jra.go.jp'],['chihou','大井','keiba.go.jp']])test('7.1.6 結果検索: '+sport,()=>{
 const r=resultLookup(make(venue),sport,now);assert.ok(r);assert.ok(r.query.includes('2027年1月1日'));assert.ok(r.query.includes('1R'));assert.ok(r.query.includes('払戻'));assert.ok(new URL(r.official).hostname.endsWith(domain));const u=new URL(r.links[0].url);assert.equal(u.origin,'https://www.google.com');assert.ok(u.searchParams.get('q').includes('site:'+domain));assert.ok(u.searchParams.get('q').includes(venue.normalize('NFKC')));
});
test('7.1.6 未来、確定済み、別レース、異常値を検索待ちから外す',()=>{
 for(const v of [{...make(),id:'x'},{...make(),round:99},make('取手','的中'),make('取手','結果待ち','2027-01-01T12:00:00Z'),make('取手','結果待ち',null),make('x site:evil.com')])assert.equal(resultLookup(v,'keirin',now),null);
 assert.ok(resultLookup(make('取手','払戻待ち'),'keirin',now));
});
