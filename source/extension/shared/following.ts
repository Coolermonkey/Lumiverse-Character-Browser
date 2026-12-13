/** Following endpoints do not promise keyword/tag search. Filter returned pages locally. */
export function followingText<T extends {name?:string;description?:string;creator?:string}>(cards:T[], search:string):T[]{
 const needle=search.trim().toLocaleLowerCase();
 return needle?cards.filter(card=>[card.name,card.description,card.creator].some(value=>String(value||'').toLocaleLowerCase().includes(needle))):cards;
}
export function followingSignIn(source:string){return `Sign in to ${source} using the account menu to see cards from creators you follow.`;}
export function janitorFollowingUrl(page:number,nsfw:boolean){
 return 'https://janitorai.com/hampter/characters?'+new URLSearchParams({page:String(page),language:'en',following:'true',mode:nsfw?'all':'sfw'});
}
export function janitorFollowingRows(data:any,page:number){
 if(!Array.isArray(data?.data))throw Error('JanitorAI did not return its Following feed.');
 const size=Number.isSafeInteger(data.size)&&data.size>0?data.size:40;
 const rows=data.data.slice(0,100);
 const hasMore=page<300&&data.data.length>0&&(Number.isSafeInteger(data.total)&&data.total>=0?page*size<data.total:data.data.length>=size);
 return {rows,hasMore};
}
