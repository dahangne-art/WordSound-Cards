import "server-only"

import Dysmsapi20170525, * as $Dysmsapi20170525 from "@alicloud/dysmsapi20170525"
import * as $OpenApi from "@alicloud/openapi-client"

import { env, isAliyunSmsConfigured } from "@/src/server/env"

let smsClient: Dysmsapi20170525 | null = null

function getSmsClient() {
  if (!isAliyunSmsConfigured()) {
    throw new Error("短信服务暂未配置")
  }

  if (!smsClient) {
    smsClient = new Dysmsapi20170525(
      new $OpenApi.Config({
        accessKeyId: env.ALIYUN_SMS_ACCESS_KEY_ID,
        accessKeySecret: env.ALIYUN_SMS_ACCESS_KEY_SECRET,
        endpoint: env.ALIYUN_SMS_ENDPOINT,
        regionId: env.ALIYUN_SMS_REGION_ID,
      }),
    )
  }

  return smsClient
}

function getSmsErrorMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message
  return "短信发送失败"
}

export async function sendAliyunSmsCode(input: {
  phone: string
  code: string
}) {
  const request = new $Dysmsapi20170525.SendSmsRequest({
    phoneNumbers: input.phone,
    signName: env.ALIYUN_SMS_SIGN_NAME,
    templateCode: env.ALIYUN_SMS_TEMPLATE_CODE,
    templateParam: JSON.stringify({
      [env.ALIYUN_SMS_TEMPLATE_PARAM_NAME]: input.code,
    }),
  })

  try {
    const response = await getSmsClient().sendSms(request)
    const body = response.body

    if (body?.code !== "OK") {
      throw new Error(body?.message || `短信发送失败：${body?.code || "UNKNOWN"}`)
    }

    return {
      requestId: body.requestId ?? null,
      bizId: body.bizId ?? null,
    }
  } catch (error) {
    throw new Error(getSmsErrorMessage(error))
  }
}
