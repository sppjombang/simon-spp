// Stub modul kosong untuk optional peer dependency (seperti @aws-sdk/client-s3 di unzipper)
// yang tidak pernah dipakai saat runtime namun di-trace secara statis oleh bundler.
const emptyModule = {};
export default emptyModule;
