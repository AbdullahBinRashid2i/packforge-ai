"use client";

// "Start designing" button: logged-in users see their saved designs first,
// everyone else goes straight to a new design.
import Link from "next/link";
import { useEffect, useState } from "react";
import { getSafeSession, getSupabaseBrowserClient } from "../../lib/supabase/browser";

export default function StartLink(props) {
  const [href, setHref] = useState("/create");
  useEffect(() => {
    getSafeSession().then((session) => session && setHref("/projects"));
  }, []);
  return <Link href={href} {...props} />;
}
