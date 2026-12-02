import http, { IncomingMessage, ServerResponse } from "http";
import * as fs from "fs";
import * as path from "path";
import { LangType, ServerSettingsType } from "./JsonType";

const Log4js = require("log4js");
Log4js.configure("log-config.json");
const logger = Log4js.getLogger("system");

function dummyHttpRequestReceiver(obj: HttpServer, request: IncomingMessage, response: ServerResponse) {
    obj.httpRequest(request, response);
}

export class HttpServer {
    server: http.Server;
    config: ServerSettingsType;
    langTxt: LangType;

    constructor(config: ServerSettingsType, srvLangTxt: LangType) {
        this.config = config;
        this.langTxt = srvLangTxt;
        this.server = http.createServer();
        this.server.on("request", (request, response) => {
            dummyHttpRequestReceiver(this, request, response);
        });

        const port = parseInt(config.http.http_port, 10) || 8080;
        const host = config.http.ip || "0.0.0.0";
        this.server.listen(port, host, () => {
            logger.info(`A web server has been started : http://${host}:${port}/`);
        });
    }

    getHttpURL() {
        return `http://${this.config.http.addr}:${this.config.http.http_port}/`;
    }

    // 静的ファイル配信ハンドラ
    httpRequest(_request: IncomingMessage, response: ServerResponse) {
        const file = "public/index.html";
        if (fs.existsSync(file)) {
            const headers: http.OutgoingHttpHeaders = { "Content-Type": "text/html" };
            const output = fs.readFileSync(file, "utf-8");
            response.writeHead(200, headers);
            response.end(output);
        } else {
            response.statusCode = 404;
            response.end("Not Found");
        }
    }
}
