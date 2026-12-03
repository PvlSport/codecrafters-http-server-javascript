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
  { body, contentType, contentEncoding, closeConnection = false } = {}
) => {
  const content = Buffer.isBuffer(body) ? body : Buffer.from(body ?? "");
  const headers = [`HTTP/1.1 ${status}`, `Content-Length: ${content.length}`];

  if (contentType) {
    headers.push(`Content-Type: ${contentType}`);
  }

  if (contentEncoding) {
    headers.push(`Content-Encoding: ${contentEncoding}`);
  }

  if (closeConnection) {
    headers.push("Connection: close");
  }

  return Buffer.concat([
    Buffer.from(`${headers.join("\r\n")}\r\n\r\n`),
    content,
  ]);
};

const getFileResponse = (filename, method, body, closeConnection) => {
  const directoryIndex = process.argv.indexOf("--directory");

  const directory =
    directoryIndex === -1 ? "/tmp/" : process.argv[directoryIndex + 1];

  const root = path.resolve(directory);
  const filePath = path.resolve(root, filename);

  if (
    !filePath.startsWith(root.endsWith(path.sep) ? root : `${root}${path.sep}`)
  ) {
    return createResponse("404 Not Found", { closeConnection });
  }

  try {
    if (method === "POST") {
      fs.writeFileSync(filePath, body);

      return createResponse("201 Created", { closeConnection });
    }

    return createResponse("200 OK", {
      body: fs.readFileSync(filePath),
      contentType: "application/octet-stream",
      closeConnection,
    });
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") {
      return createResponse("404 Not Found", { closeConnection });
    }

    return createResponse("500 Internal Server Error", { closeConnection });
  }
};

const getResponse = (
  { requestPath, headers, method, body },
  closeConnection
) => {
  if (requestPath.startsWith("/echo/")) {
    const acceptEncoding = headers["accept-encoding"];

    if (
      acceptEncoding &&
      acceptEncoding.split(",").some((encoding) => encoding.trim() === "gzip")
    ) {
      return createResponse("200 OK", {
        body: gzipSync(requestPath.slice(6)),
        contentType: "text/plain",
        contentEncoding: "gzip",
        closeConnection,
      });
    }

    return createResponse("200 OK", {
      body: requestPath.slice(6),
      contentType: "text/plain",
      closeConnection,
    });
  }

  if (requestPath === "/user-agent") {
    return createResponse("200 OK", {
      body: headers["user-agent"] ?? "",
      contentType: "text/plain",
      closeConnection,
    });
  }

  if (requestPath.startsWith("/files/")) {
    return getFileResponse(requestPath.slice(7), method, body, closeConnection);
  }

  if (requestPath === "/") {
    return createResponse("200 OK", { closeConnection });
  }

  return createResponse("404 Not Found", { closeConnection });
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
    if (socket.writableEnded) {
      return;
    }

    buffer = Buffer.concat([buffer, data]);

    try {
      while (buffer.length > 0) {
        const request = parseRequest(buffer);

        if (!request) {
          return;
        }

        buffer = buffer.subarray(request.requestEnd);

        const closeConnection = (request.headers.connection ?? "")
          .split(",")
          .some((token) => token.trim().toLowerCase() === "close");

        const response = getResponse(request, closeConnection);

        if (closeConnection) {
          socket.end(response);

          return;
        }

        socket.write(response);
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
