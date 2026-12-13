// 入力項目④：天候と風（予想の時に、締切時刻の予報を取得する）。取得先は Open-Meteo（登録不要・無料）。
// 取れなかったときは null（予想では「不明」として中立に扱う）。
import {venueOf} from './venues.mjs';
const sky=c=>c==null?null:c<=1?'晴':c<=48?'曇':(c>=71&&c<=77)||c===85||c===86?'雪':'雨';
export async function forecast(venueName,closeIso,{fetchImpl=globalThis.fetch,timeout=6000}={}){
  const v=venueOf(venueName);
  if(v.lat==null||!fetchImpl)return null;
  const url='https://api.open-meteo.com/v1/forecast?latitude='+v.lat+'&longitude='+v.lon+
    '&hourly=weather_code,wind_speed_10m,precipitation,temperature_2m&wind_speed_unit=ms&timezone=Asia%2FTokyo&forecast_days=2';
  try{
    const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),timeout);
    const res=await fetchImpl(url,{signal:ctl.signal});clearTimeout(timer);
    if(!res.ok)return null;
    const j=await res.json(),times=j?.hourly?.time;
    if(!Array.isArray(times)||!times.length)return null;
    const target=Date.parse(closeIso||new Date().toISOString());
    let best=0,gap=Infinity;
    times.forEach((t,i)=>{const d=Math.abs(Date.parse(t+':00+09:00')-target);if(d<gap){gap=d;best=i}});
    const h=j.hourly,wind=h.wind_speed_10m?.[best];
    return {sky:sky(h.weather_code?.[best]),wind:wind==null?null:Math.round(wind*10)/10,rain:h.precipitation?.[best]??null,
      temp:h.temperature_2m?.[best]??null,at:times[best],source:'Open-Meteo（予報）'};
  }catch{return null}
}
