import {test,expect} from 'bun:test';
import {
  readIdentity,readAliasField,readAliasDeclaration,readRealNameField,conciseIdentityName,
} from '../shared/lore-tagger/identity';

for(const label of ['real name','legal name','birth name']){
  test(`explicit ${label} parentheses preserve the authored identity`,()=>{
    expect(readIdentity(`Warden (${label}: Mira Vale)`)).toEqual({name:'Warden',aliases:['Mira Vale']});
  });
  test(`bare ${label} fields expose values without assigning ownership`,()=>{
    expect(readRealNameField(`${label}: Mira Vale`)).toEqual(['Mira Vale']);
    expect(readRealNameField(`**${label}:** “Mira Vale”`)).toEqual(['Mira Vale']);
    expect(readRealNameField(`${label}: "Mira Vale".`)).toEqual(['Mira Vale']);
  });
  test(`subject-anchored ${label} declarations require the exact owner`,()=>{
    expect(readAliasDeclaration(`Warden’s ${label} is Mira Vale.`,['Warden'])).toEqual(['Mira Vale']);
    expect(readAliasDeclaration(`Warden's ${label} was 'Mira Vale'.`,['Warden'])).toEqual(['Mira Vale']);
    expect(readAliasDeclaration(`Another Warden's ${label} is Mira Vale.`,['Warden'])).toEqual([]);
    expect(readAliasDeclaration(`Warden’s ${label} is Mira Vale.`,['Another Warden'])).toEqual([]);
  });
}

test('possessives after an owner ending in s remain exactly anchored',()=>{
  expect(readAliasDeclaration("James' real name is Rowan Gale.",['James'])).toEqual(['Rowan Gale']);
  expect(readAliasDeclaration("James's real name is Rowan Gale.",['James'])).toEqual(['Rowan Gale']);
  expect(readAliasDeclaration("Jameson's real name is Rowan Gale.",['James'])).toEqual([]);
});

test('a quoted nickname and explicit real name remain separate aliases',()=>{
  expect(readIdentity('Mira "Fox" Vale (birth name: Mira Rowan)')).toEqual({name:'Mira Vale',aliases:['Fox','Mira Rowan']});
  expect(readIdentity('Warden (real name: Warden)')).toEqual({name:'Warden',aliases:[]});
});

for(const value of [
  'not Mira Vale','never Mira Vale','unknown','none','N/A','Mira Vale if the ledger is correct',
  'allegedly Mira Vale','Mira Vale reportedly','Mira Vale (unconfirmed)',
  'said to be Mira Vale','believed to be Mira Vale','claimed to be Mira Vale',
  'Mira Vale, but this claim is false','Mira Vale is a healer','Mira Vale; return true',
  '"Mira Vale"; throw Error("no")','`Mira Vale`','<script>Mira Vale</script>',
]){
  test(`real-name fields reject non-asserted identity text: ${value}`,()=>{
    expect(readRealNameField(`Real name: ${value}`)).toEqual([]);
    const title=`Warden (real name: ${value})`;
    expect(readIdentity(title)).toEqual({name:title,aliases:[]});
  });
}

for(const line of [
  "Warden's real name is not Mira Vale.",
  "Warden's real name might be Mira Vale.",
  "Warden's real name is allegedly Mira Vale.",
  "Warden's real name is said to be Mira Vale.",
  "Warden's real name is Mira Vale if the ledger is correct.",
  "If the ledger is correct, Warden's real name is Mira Vale.",
  "Warden's real name is Mira Vale, but that name is false.",
  "Warden's real name is Mira Vale. This claim is incorrect.",
  '`Warden\'s real name is Mira Vale.`',
  '```text\nWarden\'s real name is Mira Vale.\n```',
]){
  test(`real-name declarations reject negation, conditions and code: ${line}`,()=>{
    expect(readAliasDeclaration(line,['Warden'])).toEqual([]);
  });
}

test('generic parentheses and unrelated field labels are not aliases',()=>{
  for(const value of ['Warden (Mira Vale)','Warden (age 42)','Warden (keeper)','Warden (name: Mira Vale)'])
    expect(readIdentity(value)).toEqual({name:value,aliases:[]});
  for(const field of ['Name: Mira Vale','Full name: Mira Vale','True name: Mira Vale','Nickname: Warden','The real name: Mira Vale'])
    expect(readRealNameField(field)).toBeNull();
});

test('the exported name validator rejects prose and does not generate first names',()=>{
  expect(conciseIdentityName('Mira Vale')).toBe('Mira Vale');
  expect(conciseIdentityName('Dr. Rowan Vale')).toBe('Dr. Rowan Vale');
  expect(conciseIdentityName('“Mira Vale”')).toBe('Mira Vale');
  for(const value of ['Mira Vale is a healer','Name: Mira Vale','<b>Mira Vale</b>','return "Mira Vale";'])
    expect(conciseIdentityName(value)).toBeNull();
});

test('existing nickname, alias-field and acronym forms retain their behavior',()=>{
  expect(readIdentity('Mira “Fox” Vale')).toEqual({name:'Mira Vale',aliases:['Fox']});
  expect(readIdentity('Mira Vale (aka Fox)')).toEqual({name:'Mira Vale',aliases:['Fox']});
  expect(readIdentity('Order of the Dawn (OD/OTD)')).toEqual({name:'Order of the Dawn',aliases:['OD','OTD']});
  expect(readAliasField('Alias: Fox, Lantern')).toEqual(['Fox','Lantern']);
  expect(readAliasDeclaration('Mira Vale is also known as Fox.',['Mira Vale'])).toEqual(['Fox']);
  expect(readAliasDeclaration('Mira Vale, aka Fox, is a healer, but the alias is false.',['Mira Vale'])).toEqual([]);
});
