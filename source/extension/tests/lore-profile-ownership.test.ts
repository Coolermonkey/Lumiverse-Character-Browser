import {expect,test} from 'bun:test';
import {tagBook} from '../shared/lore-tagger/tagger';

const run=(entries:any[])=>tagBook({bookId:'profile-adversarial',entries}).entries;
const one=(content:string,comment='Mira Vale')=>run([{uid:'entry',comment,content}])[0];

test('an explicit bracketed root character profile establishes its own subject and nickname',()=>{
  const result=one('[Description Character Mira Vale:\nAge: 34\nSpecies: Human\nNickname: Lantern\nPersonality: patient.\n]');
  expect(result.subject).toBe('Mira Vale');expect(result.type).toBe('character');expect(result.aliases).toContain('Lantern');
});

test('compact semicolon fields remain one owned profile despite ordinary rank and faction fields',()=>{
  const result=one('Name: Mira Vale; Gender: Female; Rank: Captain; Faction: Dawn Watch; Age: 34; Species: Human; Personality: patient; Alias: Lantern');
  expect(result.subject).toBe('Mira Vale');expect(result.type).toBe('character');expect(result.aliases).toContain('Lantern');
});

test('multiline profiles can pass rank and affiliation fields without treating their values as aliases',()=>{
  const result=one('Name: Mira Vale\nGender: Female\nRank: Captain\nFaction: Dawn Watch\nDungeon floors achieved: 12\nPath: River\nAge: 34\nRace: Human\nPersonality traits: patient\nNickname: Lantern');
  expect(result.type).toBe('character');expect(result.aliases).toContain('Lantern');
  expect(result.aliases).not.toContain('Dawn Watch');expect(result.aliases).not.toContain('River');
});

test('parenthesis field syntax is recognized without splitting parenthetical values into identities',()=>{
  const result=one('Name(Mira Vale); Age(34); Species(Human); Appearance(tall, with a pin (Dawn Watch)); Personality(patient); Nickname(Lantern)');
  expect(result.type).toBe('character');expect(result.aliases).toContain('Lantern');expect(result.aliases).not.toContain('Dawn Watch');
});

test('an unrelated bracketed keeper profile cannot replace or classify the enclosing city',()=>{
  const result=one('Northreach is a city on the coast.\n[Description Character Mira Vale:\nName: Mira Vale; Age: 34; Species: Human; Alias: Lantern\n]', 'Northreach');
  expect(result.subject).toBe('Northreach');expect(result.type).toBe('place');expect(result.aliases).not.toContain('Mira Vale');expect(result.aliases).not.toContain('Lantern');
});

test('a city may mention an unnamed keeper before fields without inheriting that identity',()=>{
  const result=one('Northreach is a city on the coast.\n[Keeper:\nName: Mira Vale\nAge: 34\nNickname: Lantern\nPersonality: patient\n]', 'Northreach');
  expect(result.type).not.toBe('character');expect(result.subject).toBe('Northreach');expect(result.aliases).not.toContain('Lantern');
});

test('a populated foreign field ends bare alias ownership within a bracketed profile',()=>{
  const result=one('[Description Character Mira Vale:\nAge: 34\nSpecies: Human\nKeeper: Rowan Reed\nAlias: Raven\nPersonality: shy\n]');
  expect(result.aliases).not.toContain('Raven');
});

test('an explicit change of name ends the first profile even when later fields are compact',()=>{
  const result=one('Name: Mira Vale; Age: 34; Species: Human; Name: Rowan Reed; Alias: Raven; Personality: shy');
  expect(result.subject).toBe('Mira Vale');expect(result.aliases).not.toContain('Rowan Reed');expect(result.aliases).not.toContain('Raven');
});

test('a combined character entry does not attach one member nickname to the entire group',()=>{
  const result=one('[Characters:\nName: Mira Vale; Age: 34; Nickname: Lantern\nName: Rowan Reed; Age: 40; Nickname: Raven\n]', 'Mira & Rowan');
  expect(result.subject).toBe('Mira & Rowan');expect(result.aliases).not.toContain('Lantern');expect(result.aliases).not.toContain('Raven');
});

test('a quoted example profile is not affirmative evidence about an otherwise unknown entry',()=>{
  const result=one('Example format:\n```text\n[Description Character Mira Vale:\nAge: 34\nSpecies: Human\nNickname: Lantern\n]\n```', 'Profile Formatting');
  expect(result.type).not.toBe('character');expect(result.aliases).toEqual([]);
});

test('commented profile instructions supply no character identity or alias',()=>{
  const result=one('<!-- [Description Character Mira Vale: Age: 34; Species: Human; Alias: Lantern] -->\nA weathered fragment remains.', 'Weathered Fragment');
  expect(result.type).not.toBe('character');expect(result.aliases).toEqual([]);
});

test('listed people stay references, not a renamed group or inherited aliases',()=>{
  const result=one('Members:\n- Mira Vale (real name: Mariel Vale)\n- Rowan Reed (real name: Rowan Stone)\nThe members patrol the bridge.', 'Dawn Watch');
  expect(result.subject).toBe('Dawn Watch');expect(result.aliases).not.toContain('Mariel Vale');expect(result.aliases).not.toContain('Rowan Stone');
});

test('affirmative real-name declarations link a moniker without changing the supplied subject',()=>{
  const [profile,report]=run([
    {uid:'person',comment:'Lantern',content:"[Description Character Lantern (real name: Mira Vale):\nAge: 34\nSpecies: Human\n]"},
    {uid:'report',comment:'Patrol Report',content:'Mira Vale crossed the bridge.'},
  ]);
  expect(profile.subject).toBe('Lantern');expect(profile.aliases).toContain('Mira Vale');
  expect(report.references).toContainEqual({targetId:'person',role:'mentioned'});
});

test('a denied real name is not an alias',()=>{
  const result=one("Mira Vale is a knight.\nMira Vale's real name is not Rowan Reed.");
  expect(result.aliases).not.toContain('Rowan Reed');
});

test('a conditional real-name claim is not an alias',()=>{
  const result=one("Mira Vale is a knight.\nIf the rumor is true, Mira Vale's real name is Rowan Reed.");
  expect(result.aliases).not.toContain('Rowan Reed');
});

test('a reported real-name rumor is not an alias',()=>{
  const result=one("Mira Vale is a knight.\nMira Vale's real name is reportedly Rowan Reed.");
  expect(result.aliases).not.toContain('Rowan Reed');
});

test('shared explicit real names produce ambiguity rather than choosing one identity',()=>{
  const result=run([
    {uid:'one',comment:'Lantern',content:'[Description Character Lantern (real name: Mira Vale): Age: 34; Species: Human]'},
    {uid:'two',comment:'Raven',content:'[Description Character Raven (real name: Mira Vale): Age: 35; Species: Human]'},
    {uid:'report',comment:'Patrol Report',content:'Mira Vale crossed the bridge.'},
  ]);
  expect(result[2].references).toEqual([]);expect(result[2].ambiguousNames).toContain('mira vale');
});

test('analysis preserves source text and metadata including Unicode and bracket shape',()=>{
  const entries=[{uid:'person',comment:'Míra Vale',key:['Míra'],disable:false,content:'[Description Character Míra Vale:\nAge: 34; Species: Human; Nickname: Lántern\n]'}];
  const before=JSON.stringify(entries);run(entries);expect(JSON.stringify(entries)).toBe(before);
});

test('single-quoted prose inside a compact field cannot create a new alias field',()=>{
  const result=one("Name: Mira Vale; Age: 34; Species: Human; Description: 'The copied line reads; Alias: Raven'; Personality: patient");
  expect(result.type).toBe('character');expect(result.aliases).toEqual([]);
});

test('a closing root bracket ends bare field ownership outside that profile',()=>{
  const result=one('[Description Character Mira Vale:\nAge: 34\nSpecies: Human\n]\nAlias: Raven');
  expect(result.type).toBe('character');expect(result.aliases).not.toContain('Raven');
});

test('a shorter inner fence cannot end a longer outer code block',()=>{
  const result=one('````text\n```\n# Mira Vale\nAge: 34\nSpecies: Human\nAlias: Raven\n````');
  expect(result.type).not.toBe('character');expect(result.aliases).toEqual([]);
});

test('a fence with a nonblank suffix cannot end the current code block',()=>{
  const result=one('```text\n```example\n# Mira Vale\nAge: 34\nSpecies: Human\nAlias: Raven\n```');
  expect(result.type).not.toBe('character');expect(result.aliases).toEqual([]);
});

test('an HTML code sample cannot establish the new bracketed character profile',()=>{
  const result=one('<pre><code>[Description Character Mira Vale:\nAge: 34\nSpecies: Human\nAlias: Raven\n]</code></pre>');
  expect(result.type).not.toBe('character');expect(result.aliases).toEqual([]);
});

test('an explicit alias in a one-line named profile is kept inside its owner',()=>{
  const result=one('[Description Character Mira Vale: Age: 34; Species: Human; Alias: Lantern]');
  expect(result.type).toBe('character');expect(result.aliases).toContain('Lantern');
});

test('an apostrophe inside a surname does not swallow following compact fields',()=>{
  const result=one("Name: Mira O'Neill; Age: 34; Species: Human; Alias: Lantern", "Mira O'Neill");
  expect(result.type).toBe('character');expect(result.aliases).toContain('Lantern');
});

test('curly single-quoted prose cannot create an alias field',()=>{
  const result=one('Name: Mira Vale; Age: 34; Species: Human; Description: ‘The copied line reads; Alias: Raven’; Personality: patient');
  expect(result.type).toBe('character');expect(result.aliases).toEqual([]);
});

test('an unqualified profile-for heading does not prove that a place or organization is a character',()=>{
  const result=one('Profile for Northreach\nPopulation: 12000\nDistricts: Harbor, Market\nThe walls were repaired last spring.', 'Northreach');
  expect(result.type).not.toBe('character');
});

test('a comma-separated character list cannot attach a shared nickname to its first member',()=>{
  const result=one('[Characters Mira, Rowan:\nAge: 34\nSpecies: Human\nNickname: Twin Flame\n]', 'Mira');
  expect(result.aliases).not.toContain('Twin Flame');
});

test('a demographic phrase after a comma still permits the single character nickname',()=>{
  const result=one('[Description Character Mira, Female Human, 34:\nNickname: Lantern\n]', 'Mira');
  expect(result.type).toBe('character');expect(result.aliases).toContain('Lantern');
});
