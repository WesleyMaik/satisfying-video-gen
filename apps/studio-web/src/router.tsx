import { createBrowserRouter, isRouteErrorResponse, Link, useRouteError } from "react-router";
import { api, messageOf } from "./lib/api";
import { EditorPage } from "./routes/editor";
import { LibraryPage } from "./routes/library";

function RouteError() {
  const error = useRouteError();
  return (
    <div className="grid h-dvh place-items-center p-6 text-center">
      <div className="flex max-w-md flex-col items-center gap-3">
        <p className="font-heading text-2xl font-bold">
          That was not <span className="text-primary">satisfying</span>
        </p>
        <p className="font-mono text-sm text-muted-foreground">{isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : messageOf(error)}</p>
        <p className="text-xs text-muted-foreground">Is the studio server running? Start everything with “npm run app”.</p>
        <Link to="/" className="text-sm text-primary underline-offset-4 hover:underline">
          Back to the library
        </Link>
      </div>
    </div>
  );
}

const loader = () => api.library();
/** The shell loads fast enough that a blank first frame beats a flash of placeholder. */
const HydrateFallback = () => null;

export const router = createBrowserRouter([
  { path: "/", element: <LibraryPage />, loader, HydrateFallback, errorElement: <RouteError /> },
  { path: "/videos/:id", element: <EditorPage />, loader, HydrateFallback, errorElement: <RouteError /> },
]);
