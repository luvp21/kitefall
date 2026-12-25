import Link from "next/link";

export default function NotFound() {
  return <div className="page"><section className="opening container"><h1>This one got away</h1><p className="lead">There’s no page at this address.</p><p className="actions" style={{ justifyContent: "flex-start", marginBlock: "40px 160px" }}><Link className="btn btn--primary" href="/">Back to the start</Link></p></section></div>;
}
