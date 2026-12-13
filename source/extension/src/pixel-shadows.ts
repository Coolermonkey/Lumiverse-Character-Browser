// Pixel art can paint a sprite by repeating one small, sharp-edged CSS box.
// Accept only colored offsets, with zero blur and spread, for this longer list.
export function pixelShadowCount(value:string){
  if(!value||value.length>16384)return 0;
  // CSSOM has already parsed the declaration. Hide commas inside color
  // functions before splitting its layers. The original colors are rendered.
  const layers=value.replace(/(?:rgb|hsl)a?\([\d.,% /+-]+\)/gi,'#000').split(',');
  if(layers.length>256)return 0;
  const color=/^(?:#[\da-f]{3,8}|(?!inset$|inherit$|unset$|revert$|initial$)[a-z]{1,24})$/i;
  for(const layer of layers){
    const tokens=layer.trim().split(/\s+/);
    if(color.test(tokens[0]))tokens.shift();
    else if(color.test(tokens[tokens.length-1]))tokens.pop();
    else return 0;
    if(tokens.length<2||tokens.length>4)return 0;
    for(let i=0;i<tokens.length;i++){
      const offset=/^(-?(?:\d+(?:\.\d+)?|\.\d+))(px|em|rem)?$/i.exec(tokens[i]);
      if(!offset)return 0;
      const n=Math.abs(Number(offset[1]));
      if(n&&(i>=2||!offset[2]||n>(offset[2].toLowerCase()==='px'?192:8)))return 0;
    }
  }
  return layers.length;
}
