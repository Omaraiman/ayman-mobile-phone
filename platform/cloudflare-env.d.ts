declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    LESSON_DEFAULT_CLASS_CODE?: string;
    LESSON_TEACHER_PIN_HASH?: string;
    LESSON_TEACHER_PIN_PEPPER?: string;
    BUCKET?: R2Bucket;
  }
}
