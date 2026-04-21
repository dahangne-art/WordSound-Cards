import { handleWechatNotify } from "@/src/server/services/payment-service"

export async function POST(request: Request) {
  const rawBody = await request.text()
  const isV2Xml = rawBody.trim().startsWith("<xml>")

  try {
    await handleWechatNotify(request.headers, rawBody)
    if (isV2Xml) {
      return new Response(
        "<xml><return_code><![CDATA[SUCCESS]]></return_code><return_msg><![CDATA[OK]]></return_msg></xml>",
        {
          status: 200,
          headers: { "Content-Type": "text/xml; charset=utf-8" },
        },
      )
    }
    return Response.json({ code: "SUCCESS", message: "成功" })
  } catch (error) {
    console.error("[wechat notify] error:", error)
    if (isV2Xml) {
      return new Response(
        "<xml><return_code><![CDATA[FAIL]]></return_code><return_msg><![CDATA[FAIL]]></return_msg></xml>",
        {
          status: 500,
          headers: { "Content-Type": "text/xml; charset=utf-8" },
        },
      )
    }
    return Response.json(
      { code: "FAIL", message: error instanceof Error ? error.message : "失败" },
      { status: 500 },
    )
  }
}
