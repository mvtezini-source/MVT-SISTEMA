import { createErpApp } from './app';

const PORT = Number(process.env.PORT || 3001);
const { app } = createErpApp();

app.listen(PORT, () => {
  console.log(`MVT-SISTEMA ERP rodando em http://localhost:${PORT}`);
});
