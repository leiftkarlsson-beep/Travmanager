export type Field=[string,string,string?];
export type Module={id:string;name:string;group:string;icon:string;fields:Field[];horse?:boolean;phase?:number;reusable?:string[];fixed?:Record<string,string>};
const f=(s:string):Field[]=>s.split("|").map(x=>{let [k,l,...t]=x.split(":");return [k,l||k,t.join(":")]});
export const modules:Module[]=[
{id:"horses",name:"Hästregister",group:"Stallet",icon:"horse",fields:f("name:Namn|reg:Registreringsnummer|gender:Kön:select:Hingst,Sto,Valack|birth:Född:date|breed:Ras|color:Färg|chip:Chipnummer|status:Status:select:I träning,Vila,Skadad,Unghäst,Avel,Såld|owner:Ägare och andelar|trainer:Tränare|breeder:Uppfödare|box:Box / stallplats|keeper:Passhästansvarig|front:Framskor|back:Bakskor|shoeLast:Senaste skoning:date|shoeNext:Nästa skoning:date|gear:Utrustning|goal:Mål / klass|photo:Tidigare bildlänk (valfri)|notes:Temperament / beskrivning:textarea|source:Datakälla")},
{id:"pedigree",name:"Stamtavla",group:"Stallet",icon:"git-branch",horse:true,fields:f("father:Far|mother:Mor|mf:Morfar|breeder:Uppfödare|link:Länk till Svensk Travsport|siblings:Syskon|offspring:Avkommor|earnings:Intjänat (kr):number|starts:Starter:number|wins:Segrar:number|seconds:Andrapris:number|thirds:Tredjepris:number|places:Plats (1–3):number|record:Rekord|source:Datakälla")},
{id:"training",name:"Träningskalender",group:"Stallet",icon:"calendar",horse:true,fields:f("date:Datum:date|time:Tid:time|type:Träningsform:select:Jobb,Intervaller,Heat,Joggning,Vila,Simning,Skrittmaskin|distance:Distans (m):number|pace:Tempo / km-tid|track:Bana|driver:Kusk / ryttare|pulse:Puls:number|recovery:Pulsåterhämtning|status:Status:select:Planerad,Genomförd,Inställd|notes:Kommentar efter pass:textarea")},
{id:"races",name:"Loppsplanering",group:"Stallet",icon:"trophy",horse:true,fields:f("date:Startdatum:date|deadline:Anmälningsdatum:date|time:Starttid:time|track:Bana|distance:Distans (m):number|driver:Kusk|status:Status:select:Planerad,Anmäld,Startad,Inställd|result:Resultat|earnings:Prispengar (kr):number|notes:Proposition / villkor:textarea|placement:Placering:number|km:Kilometertid|method:Startmetod|post:Startspår:number|gear:Utrustning|source:Datakälla")},
{id:"staff",name:"Personal & passhästar",group:"Stallet",icon:"users",fields:f("name:Namn|role:Roll:select:Hästskötare,Tränare,Administratör,Hovslagare,Veterinär,Banskötare,Övriga|phone:Mobilnummer|email:E-post:email|employment:Anställning|horses:Passhästar:horse-picker|schedule:Schema|vacation:Semester")},
{id:"tasks",name:"Arbetsuppgifter",group:"Stallet",icon:"list-checks",fields:f("date:Datum:date|time:Tid:time|name:Arbetsuppgift|person:Ansvarig|period:Tillfälle:select:Morgon,Dag,Kväll|status:Status:select:Planerad,Genomförd|notes:Checklista / avvikelse:textarea")},
{id:"vet",name:"Veterinärjournal",group:"Hälsa & omsorg",icon:"heart-pulse",horse:true,fields:f("date:Datum:date|vet:Veterinär|reason:Orsak|diagnosis:Diagnos|treatment:Behandling|medicine:Medicin|medicineEnd:Medicin avslutas:date|test:Prov / provsvar|restUntil:Vila till:date|withdrawal:Registrerad karens till:date|followup:Återbesök:date|status:Bedömning:select:Ej startklar,Under uppföljning,Avslutad|notes:Kommentar:textarea")},
{id:"vaccines",name:"Vaccinjournal",group:"Hälsa & omsorg",icon:"syringe",horse:true,fields:f("type:Vaccintyp:select:A2 / influensa,Stelkramp,Annat|date:Vaccinationsdatum:date|dose:Dos:select:A,B,C,R (revaccination),Annat|next:Nästa dos enligt veterinär:date|vet:Vaccinatör|brand:Vaccinfabrikat|batch:Batchnummer|signature:Signatur|notes:Kommentar:textarea")},
{id:"farrier",name:"Hovslagare",group:"Hälsa & omsorg",icon:"wrench",horse:true,fields:f("date:Datum:date|name:Hovslagare|work:Åtgärd|front:Skor fram|back:Skor bak|next:Nästa skoning:date|notes:Kommentar:textarea")},
{id:"feed",name:"Foderstat",group:"Hälsa & omsorg",icon:"wheat",horse:true,fields:f("date:Gäller från:date|meal:Utfodringstillfälle:select:Morgon,Lunch,Kväll,Natt|forage:Hö / hösilage (kg):number|concentrate:Kraftfoder (kg):number|minerals:Mineraler / mängd|supplement:Tillskott / mängd|weight:Vikt (kg):number|condition:Hullbedömning|notes:Ändring / orsak:textarea")},
{id:"owners",name:"Ägarkommunikation",group:"Ägare & ekonomi",icon:"message-square",horse:true,fields:f("date:Datum:date|owner:Ägare|subject:Ämne|message:Meddelande / månadsrapport:textarea|share:Delningslänk")},
{id:"media",name:"Bilder & media",group:"Ägare & ekonomi",icon:"image",horse:true,fields:f("date:Datum:date|type:Typ:select:Träning,Lopp,Veterinär,Profil,Annat|name:Beskrivning|url:Media-URL|notes:Kommentar:textarea")},
{id:"economy",name:"Ekonomi per häst",group:"Ägare & ekonomi",icon:"wallet",horse:true,fields:f("date:Datum:date|type:Typ:select:Intäkt,Kostnad|category:Kategori:select:Träningsavgift,Veterinär,Hovslagare,Foder,Transport,Startavgift,Prispengar,Ägarutdelning,Övrigt|amount:Belopp (kr):number|owner:Ägare / andel|status:Status:select:Öppen,Avstämd,Betald|notes:Underlag:textarea|source:Datakälla")},
{id:"reminders",name:"Påminnelser",group:"Stallet",icon:"bell",horse:true,fields:f("date:Förfallodatum:date|name:Påminnelse|status:Status:select:Öppen,Klar|notes:Kommentar:textarea")},
...[
["inventory","Lagerhantering","name:Artikel|quantity:Antal:number|unit:Enhet|limit:Beställningspunkt:number|supplier:Leverantör"],
["transport","Transportplanering","date:Datum:date|name:Resa|driver:Förare|destination:Destination|amount:Kostnad (kr):number"],
["facilities","Anläggningsregister","name:Anläggning / box|type:Typ|status:Status|next:Nästa underhåll:date"],
["contracts","Avtal & försäkringar","name:Avtal|party:Motpart|date:Start:date|next:Slutdatum:date|url:Dokumentlänk"],
["breeding","Avelsregister","date:Datum:date|name:Händelse|partner:Partner|notes:Kommentar:textarea|source:Datakälla"],
["budget","Ekonomistyrning","name:Budgetpost|period:Period|budget:Budget (kr):number|actual:Utfall (kr):number|forecast:Prognos (kr):number"],
["documents","Dokumenthantering","name:Dokument|date:Datum:date|url:Dokumentlänk|notes:Kommentar:textarea"],
["safety","Arbetsmiljö","date:Datum:date|name:Risk / incident|notes:Åtgärd:textarea|status:Status"],
["purchases","Inköpshantering","date:Datum:date|name:Beställning|supplier:Leverantör|amount:Belopp (kr):number|status:Status"],
["sales","Hästförsäljning","date:Datum:date|name:Annons|amount:Pris (kr):number|url:Annonslänk|status:Status"]
].map(([id,name,fields])=>({id,name,group:"Verksamhet",icon:"folder",fields:f(fields),phase:2,horse:["breeding","documents","sales"].includes(id)}))];
// Only ordinary, user-entered single-line text fields are reusable. Dedicated
// controls and sensitive identifiers, links and narrative fields stay as they are.
const stallGroups=new Set(["Stallet","Hälsa & omsorg","Ägare & ekonomi","Verksamhet"]);
const excludedKeys=new Set(["reg","chip","phone","email","photo","link","url","share","source","notes","message","destination","signature"]);
const excludedLabel=/^(checklista|kommentar|ändring|meddelande|delningslänk|media|underlag|datakälla|destination|dokumentlänk|åtgärd|annons)/i;
for(const mod of modules)mod.reusable=stallGroups.has(mod.group)&&mod.id!=="tasks"?mod.fields.filter(([key,label,type])=>!type&&!excludedKeys.has(key)&&!excludedLabel.test(label)).map(([key])=>key):[];
// New sales entries always point to the official portal requested by the user.
const sales=modules.find(m=>m.id==="sales")!;
sales.fixed={name:"Använd gärna Hästtorget för att skapa din hästannons på nedanstående länk",url:"https://www.hasttorget.se"};
export const roles=["Tränare","Hästskötare","Hästägare","Veterinär","Systemadmin"];
export const plans=[["Amatör","99","5"],["Small","299","20"],["Professional","599","60"],["Enterprise","999","Obegränsat"]];
