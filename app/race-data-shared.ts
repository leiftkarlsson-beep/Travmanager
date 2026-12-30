export const categories={basic:"Grunduppgifter",pedigree:"Stamtavla",ownership:"Ägare och träningslista",calendar:"Tävlingskalender och propositioner",starts:"Startlistor",results:"Tävlingsresultat",statistics:"Tävlingsstatistik",prize:"Prispengar",breeding:"Avel och avkommor"} as const;
export type Category=keyof typeof categories;
export const intervals:Record<Category,number>={basic:24,pedigree:168,ownership:24,calendar:24,starts:1,results:1,statistics:24,prize:24,breeding:168};
export const SOURCE="TEST – Race Data (fiktiv)";
