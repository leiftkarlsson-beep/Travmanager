import type {Metadata} from "next";
import "./globals.css";
export const metadata:Metadata={title:"TravManager | Bangz",description:"Digital stalladministration för travtränare",referrer:"no-referrer"};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="sv"><body>{children}</body></html>}
