import { CrujiHomePage } from "../features/cruji/CrujiHomePage";
import { AppUpdateNotice } from "../shared/components/AppUpdateNotice";
import { DialogHost } from "../shared/components/DialogHost";

export function App() {
  return (
    <>
      <CrujiHomePage />
      <AppUpdateNotice />
      <DialogHost />
    </>
  );
}
