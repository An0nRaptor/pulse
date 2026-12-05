import { useEffect, useState } from "react";
import { api } from "./api.js";

// The public demo store's id, fetched once and shared by every caller.
let pending = null;
export function demoSite() {
    pending ||= api("/sites").then(d => d.demo).catch(() => {
        pending = null;
        return null;
    });
    return pending;
}

export function useDemoId() {
    const [id, setId] = useState(null);
    useEffect(() => {
        let live = true;
        demoSite().then(d => live && setId(d?.id || null));
        return () => {
            live = false;
        };
    }, []);
    return id;
}
