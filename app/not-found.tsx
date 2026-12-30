import Link from "next/link";

export default function NotFound() {
  return (
    <div className="message">
      <h1>There’s no report here</h1>
      <p className="lead">The link may be incomplete. Ask for it again, or run a new check.</p>
      <p><Link href="/">Check a page</Link></p>
    </div>
  );
}
