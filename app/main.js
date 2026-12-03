import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { gzipSync } from "node:zlib";

const parseHeaders = (rows) => {
  const headers = {};

  for (const row of rows) {
    const separator = row.indexOf(":");

    if (separator !== -1) {
      headers[row.slice(0, separator).toLowerCase()] = row
        .slice(separator + 1)
        .trim();
    }
  }

  return headers;
};

const createResponse = (
  status,
  body,
  contentType,
  contentEncoding,
  connection
) => {
  const content = Buffer.isBuffer(body) ? body : Buffer.from(body ?? "");
  const headers = [`HTTP/1.1 ${status}`, `Content-Length: ${content.length}`];

  if (contentType) {
    headers.push(`Content-Type: ${contentType}`);
  }

  if (contentEncoding) {
    headers.push(`Content-Encoding: ${contentEncoding}`);
  }

  if (connection) {
    headers.push(`Connection: close`);
  }

  return Buffer.concat([
    Buffer.from(`${headers.join("\r\n")}\r\n\r\n`),
    content,
  ]);
};

const getFileResponse = (filename, method, body) => {
  const directoryIndex = process.argv.indexOf("--directory");

  const directory =
    directoryIndex === -1 ? "/tmp/" : process.argv[directoryIndex + 1];

  const root = path.resolve(directory);
  const filePath = path.resolve(root, filename);

  if (
    !filePath.startsWith(root.endsWith(path.sep) ? root : `${root}${path.sep}`)
  ) {
    return createResponse("404 Not Found");
  }

  try {
    if (method === "POST") {
      fs.writeFileSync(filePath, body);

      return createResponse("201 Created");
    }

    return createResponse(
      "200 OK",
      fs.readFileSync(filePath),
      "application/octet-stream"
    );
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") {
      return createResponse("404 Not Found");
    }

    return createResponse("500 Internal Server Error");
  }
};

const getResponse = ({ requestPath, headers, method, body }) => {
  if (requestPath.startsWith("/echo/")) {
    const acceptEncoding = headers["accept-encoding"];
    const connectionHeader = headers["connection"];

    if (
      acceptEncoding &&
      acceptEncoding.split(",").some((encoding) => encoding.trim() === "gzip")
    ) {
      return createResponse(
        "200 OK",
        gzipSync(requestPath.slice(6)),
        "text/plain",
        "gzip",
        connectionHeader === "close"
      );
    }

    return createResponse("200 OK", requestPath.slice(6), "text/plain");
  }

  if (requestPath === "/user-agent") {
    return createResponse("200 OK", headers["user-agent"] ?? "", "text/plain");
  }

  if (requestPath.startsWith("/files/")) {
    return getFileResponse(requestPath.slice(7), method, body);
  }

  if (requestPath === "/") {
    return createResponse("200 OK");
  }

  return createResponse("404 Not Found");
};

const parseRequest = (buffer) => {
  const headerEnd = buffer.indexOf("\r\n\r\n");

  if (headerEnd === -1) {
    return null;
  }

  const [requestLine, ...rows] = buffer
    .subarray(0, headerEnd)
    .toString()
    .split("\r\n");

  const [method, requestPath] = requestLine.split(" ");
  const headers = parseHeaders(rows);
  const contentLength = Number(headers["content-length"] ?? 0);

  if (
    !requestPath ||
    !Number.isSafeInteger(contentLength) ||
    contentLength < 0
  ) {
    throw new Error("Invalid request framing");
  }

  const requestEnd = headerEnd + 4 + contentLength;

  if (buffer.length < requestEnd) {
    return null;
  }

  return {
    method,
    requestPath,
    headers,
    body: buffer.subarray(headerEnd + 4, requestEnd),
    requestEnd,
  };
};

const server = net.createServer((socket) => {
  let buffer = Buffer.alloc(0);
  socket.on("data", (data) => {
    buffer = Buffer.concat([buffer, data]);

    try {
      while (buffer.length > 0) {
        const request = parseRequest(buffer);

        if (!request) {
          return;
        }

        buffer = buffer.subarray(request.requestEnd);
        socket.write(getResponse(request));

        if (request.headers["connection"] === "close") {
          socket.destroy();
        }
      }
    } catch {
      socket.end(createResponse("400 Bad Request"));
    }
  });
  socket.on("error", () => {
    socket.destroy();
  });
});

server.listen(4221, "localhost");
