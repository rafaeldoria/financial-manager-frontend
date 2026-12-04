export default function Brand() {
  return (
    <span className="inline-flex items-center gap-2.5 text-sm font-semibold">
      <span aria-hidden="true" className="flex size-8 shrink-0 items-end justify-center gap-[3px] rounded-control bg-accent-fill pb-2">
        <span className="h-1.5 w-[3px] rounded-full bg-on-accent" />
        <span className="h-2.5 w-[3px] rounded-full bg-on-accent" />
        <span className="h-4 w-[3px] rounded-full bg-on-accent" />
      </span>
      Financial Manager
    </span>
  );
}
