// Manufacturer packshots for existing ALTER EGO products. Uploaded R2 photos take precedence.
export function cataloguePhoto(name:string,brand:string,size=""){
 if(/DR[. ]*JACKSON/i.test(brand)){const n=name.toUpperCase(),ml=Number(size.match(/\d+/)?.[0]);if(/ACEITE.*BARBA|ELIXIR 5.0/.test(n))return "/assets/products/dr-beard-oil.jpg";if(/ALTA FIJACION|ANTIDOT 1.2/.test(n))return "/assets/products/dr-pomade-strong.jpg";if(/FIJACION MEDIA|ANTIDOT 1.0/.test(n))return "/assets/products/dr-pomade-medium.jpg";if(/CHAMP|POTION 1.0/.test(n)&&[100,200].includes(ml))return "/assets/products/dr-shampoo-"+ml+".jpg";return null;}
 if(!/ALTER\s*EGO/i.test(brand))return null;
 const n=name.toUpperCase();
 if(n.includes('NOURISH CONDITIONER'))return '/assets/products/nourish-conditioner.png';
 const options:[string,string][]=[['ENERGIZING SHAMPOO','energizing-shampoo'],['SILK OIL SHAMPOO','silk-oil-shampoo'],['SILK OIL BLEND OIL','silk-oil-blend-oil'],['SILVER SHAMPOO','silver-shampoo'],['SILVER CONDITIONER','silver-conditioner'],['COLOR SHAMPOO','color-care-shampoo'],['COLOR MASK','color-care-mask'],['DETOX SHAMPOO','detox-shampoo'],['VOLUME SHAMPOO','volume-shampoo'],['SILK OIL CONDITIONER','silk-oil-conditioner'],['FILLER SHAMPOO','filler-shampoo']];
 const photo=options.find(([label])=>n.includes(label));return photo?'/assets/products/'+photo[1]+'.jpg':null;
}
// Published manufacturer EANs for the stated pack sizes; one legacy distributor reference.
export function catalogueCode(name:string,brand:string,size=""){
 if(/DR[. ]*JACKSON/i.test(brand)){const n=name.toUpperCase(),ml=Number(size.match(/\d+/)?.[0]);if(/ACEITE.*BARBA|ELIXIR 5.0/.test(n)&&ml===30)return "DRJ012";if(/ALTA FIJACION|ANTIDOT 1.2/.test(n)&&ml===100)return "DRJ017";if(/FIJACION MEDIA|ANTIDOT 1.0/.test(n)&&ml===100)return "DRJ011";if(/CHAMP|POTION 1.0/.test(n))return ({100:"DRJ003",200:"DRJ006",800:"DRJ026"} as Record<number,string>)[ml]||"";return "";}
 const expected=/NOURISH CONDITIONER/i.test(name)?200:/BLEND OIL/i.test(name)?100:300;if(size&&Number(size.match(/\d+/)?.[0])!==expected)return "";
 if(!/ALTER\s*EGO/i.test(brand))return '';
 const codes:[string,string][]=[['ENERGIZING SHAMPOO','8008277327464'],['SILK OIL SHAMPOO','8008277327648'],['SILK OIL BLEND OIL','8008277327686'],['SILVER SHAMPOO','8008277327723'],['SILVER CONDITIONER','AE1032774'],['COLOR SHAMPOO','8008277327761'],['COLOR MASK','8008277327785'],['DETOX SHAMPOO','8008277001432'],['VOLUME SHAMPOO','8008277329291'],['SILK OIL CONDITIONER','8008277327662'],['NOURISH CONDITIONER','8008277460918'],['FILLER SHAMPOO','8008277328478']];
 return codes.find(([label])=>name.toUpperCase().includes(label))?.[1]||'';
}
