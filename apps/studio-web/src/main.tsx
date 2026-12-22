import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import "./app.css";
import { router } from "./router";
import { Toaster } from "./ui/toast";

const root = document.getElementById("root");
if (!root) throw new Error("The studio page has no #root element.");
createRoot(root).render(
  <StrictMode>
    <Toaster>
      <RouterProvider router={router} />
    </Toaster>
  </StrictMode>,
);
