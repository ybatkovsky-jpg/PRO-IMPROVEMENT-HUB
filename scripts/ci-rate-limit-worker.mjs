import { Agent, request } from "node:https";

const origin = process.env.HUB_RATE_TEST_ORIGIN;
const localAddress = process.env.HUB_RATE_TEST_LOCAL_ADDRESS;
const count = Number(process.env.HUB_RATE_TEST_COUNT);
if (!origin || !/^127\\.0\\.0\\.[2-9]$/.test(localAddress ?? "") ||
    !Number.isInteger(count) || count < 1 || count > 100) {
  throw new Error("Invalid disposable rate-limit worker configuration");
}
const target = new URL(origin);
const agent = new Agent({keepAlive:true,maxSockets:12,localAddress});
async function post() {
  return await new Promise((resolve,reject) => {
    const req = request({
      protocol:target.protocol,hostname:target.hostname,port:target.port,
      path:"/api/owner",method:"POST",agent,rejectUnauthorized:false,
      headers:{Origin:origin,"Content-Type":"application/json"},
    },response => {
      response.resume();
      resolve(response.statusCode);
    });
    req.once("error",reject);
    req.setTimeout(10000,() => req.destroy(new Error("rate-limit worker request timeout")));
    req.end("{}");
  });
}
try {
  const statuses = await Promise.all(Array.from({length:count},post));
  process.stdout.write(JSON.stringify({localAddress,statuses}));
} catch (error) {
  console.error("rate-limit worker failed",error);
  process.exitCode = 1;
} finally {
  agent.destroy();
}
