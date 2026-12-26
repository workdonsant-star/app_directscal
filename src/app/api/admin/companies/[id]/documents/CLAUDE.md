# Arquivos da empresa

POST recebe PDF de relatório ou PDF/DOCX de ativo, até 10 MB, do superadmin autenticado. A empresa vem da URL e é resolvida no servidor; arquivos ficam em bucket privado e metadados isolados por organização. Upload publicado aparece imediatamente ao cliente. DELETE remove um arquivo da empresa. A criação de pasta usa a mesma navegação de categorias dos ativos.

POST devolve 409 se a pasta sumir entre a validação inicial e o registro. A camada de dados solicita a remoção do objeto recém-enviado. Relatórios continuam independentes das pastas.

No upload, preserve a distinção entre erro de domínio e falha interna sem registrar nome, caminho ou exceção.
