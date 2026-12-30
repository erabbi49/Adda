#include <jni.h>
#include <string.h>
int td_create_client_id(void);
void td_send(int, const char *);
const char *td_receive(double);
JNIEXPORT jint JNICALL Java_com_rabbi_lite_Tg_create(JNIEnv *e, jclass c) { return td_create_client_id(); }
JNIEXPORT void JNICALL Java_com_rabbi_lite_Tg_send(JNIEnv *e, jclass c, jint id, jstring s) {
  const char *u = (*e)->GetStringUTFChars(e, s, 0);
  td_send(id, u);
  (*e)->ReleaseStringUTFChars(e, s, u);
}
/* bytes, not NewStringUTF: emoji in bot replies would crash it */
JNIEXPORT jbyteArray JNICALL Java_com_rabbi_lite_Tg_receive(JNIEnv *e, jclass c, jdouble t) {
  const char *r = td_receive(t);
  if (!r) return 0;
  jsize n = strlen(r);
  jbyteArray a = (*e)->NewByteArray(e, n);
  (*e)->SetByteArrayRegion(e, a, 0, n, (const jbyte *) r);
  return a;
}
