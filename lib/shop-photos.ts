// Manufacturer packshots for existing ALTER EGO products. Uploaded R2 photos take precedence.
export function cataloguePhoto(name:string,brand:string){
 if(!/ALTER\s*EGO/i.test(brand))return null;
 const n=name.toUpperCase();
 if(n.includes('NOURISH CONDITIONER'))return '/assets/products/nourish-conditioner.png';
 const options:[string,string][]=[['ENERGIZING SHAMPOO','energizing-shampoo'],['SILK OIL SHAMPOO','silk-oil-shampoo'],['SILK OIL BLEND OIL','silk-oil-blend-oil'],['SILVER SHAMPOO','silver-shampoo'],['SILVER CONDITIONER','silver-conditioner'],['COLOR SHAMPOO','color-care-shampoo'],['COLOR MASK','color-care-mask'],['DETOX SHAMPOO','detox-shampoo'],['VOLUME SHAMPOO','volume-shampoo'],['SILK OIL CONDITIONER','silk-oil-conditioner'],['FILLER SHAMPOO','filler-shampoo']];
 const photo=options.find(([label])=>n.includes(label));return photo?'/assets/products/'+photo[1]+'.jpg':null;
}
