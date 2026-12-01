// Cosmetic product descriptions. Supplier links and purchase prices are never public data.
export function catalogueCopy(name:string,brand:string){
 const n=name.toUpperCase();
 if(/DR[. ]*JACKSON/i.test(brand)){
  if(/ACEITE.*BARBA|ELIXIR 5.0/.test(n))return {name:'Elixir 5.0 · Aceite para barba',description:'Un aceite de textura ligera para suavizar la barba, aportar brillo y acompañar el cuidado diario.',category:'barba'};
  if(/ALTA FIJACION|ANTIDOT 1.2/.test(n))return {name:'Antidot 1.2 · Pomada de fijación alta',description:'Define tu peinado con una fijación alta y un acabado brillante. Textura en pasta que se trabaja entre las manos.',category:'styling'};
  if(/FIJACION MEDIA|ANTIDOT 1.0/.test(n))return {name:'Antidot 1.0 · Pomada de fijación media',description:'Textura cremosa para dar forma al cabello con fijación media y un acabado con brillo.',category:'styling'};
  if(/CHAMP|POTION 1.0/.test(n))return {name:'Potion 1.0 · Champú para cabello y cuerpo',description:'Limpieza diaria de cabello y cuerpo en una fórmula versátil. Elige el formato que mejor acompañe tu rutina.',category:'champu'};
  if(/TEXTURIZANTE|ANTIDOT 1.6/.test(n))return {name:'Antidot 1.6 · Spray de sal marina',description:'Un acabado desenfadado con textura y volumen. El formato de esta referencia está pendiente de comprobar.',category:'styling'};
 }
 if(/ALTER\s*EGO/i.test(brand)){
  const rows=[
   ['ENERGIZING SHAMPOO','ScalpEgo · Champú Energizing','Limpieza para el cabello frágil que acompaña la rutina de cuidado del cuero cabelludo.','champu'],
   ['SILK OIL SHAMPOO','Silk Oil · Champú suavizante','Limpia con suavidad y ayuda a controlar el encrespamiento para un cabello más manejable.','champu'],
   ['SILK OIL BLEND OIL','Silk Oil · Aceite de acabado','Un aceite de acabado para suavizar medios y puntas, controlar el encrespamiento y realzar el brillo.','aceite'],
   ['SILK OIL CONDITIONER','Silk Oil · Acondicionador','Suaviza el cabello, facilita el desenredado y completa la rutina de cuidado contra el encrespamiento.','acondicionador'],
   ['SILVER SHAMPOO','ChromEgo · Champú Silver','Champú matizador para el cuidado del cabello rubio, gris o decolorado. Ayuda a neutralizar reflejos amarillos.','champu'],
   ['SILVER CONDITIONER','ChromEgo · Acondicionador Silver','Un cuidado matizador que suaviza y facilita el desenredado de cabellos rubios, grises o decolorados.','acondicionador'],
   ['COLOR SHAMPOO','ChromEgo · Champú Color Care','Limpieza suave para el cabello teñido, pensada para acompañar el cuidado del color entre visitas al salón.','champu'],
   ['COLOR MASK','ChromEgo · Mascarilla Color Care','Cuidado nutritivo para el cabello teñido: suavidad, brillo y una textura más fácil de peinar.','mascarilla'],
   ['NOURISH CONDITIONER','CureEgo · Acondicionador Nourish','Nutrición y suavidad para el cabello seco, con un acabado más manejable y fácil de desenredar.','acondicionador'],
   ['VOLUME SHAMPOO','CureEgo · Champú Volume','Limpieza ligera para el cabello fino o sin volumen. Aporta una sensación de cuerpo sin apelmazar.','champu'],
   ['FILLER SHAMPOO','CureEgo · Champú Filler','Champú para el cuidado del cabello fino que busca cuerpo, suavidad y un acabado con más presencia.','champu'],
   ['DETOX SHAMPOO','ScalpEgo · Champú Detox','Limpieza del cabello y cuero cabelludo para una sensación fresca y ligera.','champu']
  ];const r=rows.find(r=>n.includes(r[0]));if(r)return {name:r[1],description:r[2],category:r[3]};
 }
 return null;
}
