#include "test.h"
#include "json.h"
void test_json(void) {
    JsonObject o;
    double v;
    CHECK(json_parse("{\"id\":\"S\\u0034\"}", &o));
    CHECK(!strcmp(json_text(&o, "id"), "S4"));
    CHECK(!json_parse("{\"id\":\"\\ud800\"}", &o));
    CHECK(!json_parse("{\"id\":\"\\u0000\"}", &o));
    CHECK(json_parse("{\"id\":\"S4\",\"percent\":20,\"playing\":false}", &o));
    CHECK(!strcmp(json_text(&o, "id"), "S4"));
    CHECK(json_number(&o, "percent", &v));
    NEAR(v, 20);
    const char *bad[] = {"[]",         "{\"x\":NaN}",       "{\"x\":01}", "{\"x\":+1}",
                         "{\"x\":1,}", "{\"x\":1,\"x\":2}", "{} garbage", "{\"x\":1e999}"};
    for (size_t i = 0; i < sizeof(bad) / sizeof(*bad); i++)
        CHECK(!json_parse(bad[i], &o));
    Json j;
    json_init(&j);
    json_string(&j, "\"quote\"\n");
    CHECK(!strcmp(j.data, "\"\\\"quote\\\"\\u000a\""));
    json_free(&j);
}
