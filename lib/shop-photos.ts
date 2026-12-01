// Manufacturer packshots for existing ALTER EGO products. Uploaded R2 photos take precedence.
export function cataloguePhoto(name:string,brand:string){
 if(!/ALTER\s*EGO/i.test(brand))return null;
 const n=name.toUpperCase();
 if(n.includes('NOURISH CONDITIONER'))return '/assets/products/nourish-conditioner.png';
 const options:[string,string][]=[['ENERGIZING SHAMPOO','energizing-shampoo'],['SILK OIL SHAMPOO','silk-oil-shampoo'],['SILK OIL BLEND OIL','silk-oil-blend-oil'],['SILVER SHAMPOO','silver-shampoo'],['SILVER CONDITIONER','silver-conditioner'],['COLOR SHAMPOO','color-care-shampoo'],['COLOR MASK','color-care-mask'],['DETOX SHAMPOO','detox-shampoo'],['VOLUME SHAMPOO','volume-shampoo'],['SILK OIL CONDITIONER','silk-oil-conditioner'],['FILLER SHAMPOO','filler-shampoo']];
 const photo=options.find(([label])=>n.includes(label));return photo?'/assets/products/'+photo[1]+'.jpg':null;
}
// Published manufacturer EANs for the stated pack sizes; one legacy distributor reference.
export function catalogueCode(name:string,brand:string){
 if(!/ALTER\s*EGO/i.test(brand))return '';
 const codes:[string,string][]=[['ENERGIZING SHAMPOO','8008277327464'],['SILK OIL SHAMPOO','8008277327648'],['SILK OIL BLEND OIL','8008277327686'],['SILVER SHAMPOO','8008277327723'],['SILVER CONDITIONER','AE1032774'],['COLOR SHAMPOO','8008277327761'],['COLOR MASK','8008277327785'],['DETOX SHAMPOO','8008277001432'],['VOLUME SHAMPOO','8008277329291'],['SILK OIL CONDITIONER','8008277327662'],['NOURISH CONDITIONER','8008277460918'],['FILLER SHAMPOO','8008277328478']];
 return codes.find(([label])=>name.toUpperCase().includes(label))?.[1]||'';
}
