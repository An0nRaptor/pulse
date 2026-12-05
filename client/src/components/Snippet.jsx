import { CopyButton } from "./ui.jsx";

export default function Snippet({ code, label = "Copy snippet" }) {
    return (
        <div className="relative">
            <pre className="overflow-x-auto rounded-lg bg-slate-900 p-4 pr-24 font-mono text-[13px] leading-relaxed text-slate-100">
                <code>{code}</code>
            </pre>
            <CopyButton text={code} label={label} className="absolute right-2 top-2 border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700" />
        </div>
    );
}
