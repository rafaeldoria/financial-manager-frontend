export default function FormFeedback({ error, pending, success }) {
  return (
    <>
      <div role="alert" aria-atomic="true">
        {error && (
          <p className="mt-4 rounded-control border border-danger bg-danger/5 px-3 py-2 text-sm text-danger">
            <strong>Error. </strong>{error}
          </p>
        )}
      </div>
      <div role="status" aria-atomic="true">
        {pending && <p className="mt-4 text-sm text-muted">{pending}</p>}
        {success && (
          <p className="mt-4 rounded-control border border-success bg-success/5 px-3 py-2 text-sm text-success">
            <strong>Success. </strong>{success}
          </p>
        )}
      </div>
    </>
  );
}
