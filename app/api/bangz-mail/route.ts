import {getAppUser} from "../../app-auth";
import {bridgeGet,bridgePost} from "../../bangz-mail-bridge";
export const dynamic="force-dynamic";
export async function GET(req:Request){const u=await getAppUser();return u?.admin?bridgeGet(req):Response.json({error:"Administratörsbehörighet krävs"},{status:403})}
export async function POST(req:Request){const u=await getAppUser();return u?.admin?bridgePost(req):Response.json({error:"Administratörsbehörighet krävs"},{status:403})}
