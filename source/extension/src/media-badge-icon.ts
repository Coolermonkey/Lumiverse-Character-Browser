import {CardMedia} from '../shared/media-types';

export function mediaBadgeIcon(doc:Document,media:number){
  const ns='http://www.w3.org/2000/svg',svg=doc.createElementNS(ns,'svg');
  for(const [key,value] of Object.entries({viewBox:'0 0 28 28',width:'26',height:'26',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(key,value);
  svg.style.verticalAlign='middle';svg.style.flexShrink='0';
  const path=(d:string)=>{const p=doc.createElementNS(ns,'path');p.setAttribute('d',d);svg.append(p);};
  if(media&CardMedia.Chat){
    svg.dataset.mediaIcon='chat';
    path('M10 5H6a3 3 0 0 0-3 3v11a3 3 0 0 0 3 3h2v4l5-4h6a3 3 0 0 0 3-3v-2');
    path('M13 2h12v12H13z M14 11l3-3 3 3 2-2 3 3 M21 5h.01');
  }else{
    svg.dataset.mediaIcon=media&CardMedia.Gallery?'gallery':'page';
    path('M4 4h20v20H4z M5 20l6-7 5 5 3-4 5 6 M18 9h.01');
  }
  return svg;
}
