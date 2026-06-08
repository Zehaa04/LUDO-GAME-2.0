import { createApp } from "./app";


const app = createApp();

app.listen(port, () => {
  console.log(`Backend listening on :${port}`);
});
