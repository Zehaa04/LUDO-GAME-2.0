import app from './app';

const PORT = process.env.PORT || 3005;

app.listen(PORT, () => {
    console.log(`[Dice Service] microservice running successfully at http://localhost:${PORT}`);
});