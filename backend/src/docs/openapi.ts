export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'RekvisitRegister API',
    version: '1.0.0',
    description: 'API-dokumentation for RekvisitRegisters login, søgning og lån.',
  },
  servers: [{ url: '/', description: 'Samme server som Swagger UI' }],
  paths: {
    '/platform/associations': {
      get: {
        summary: 'Hent alle foreninger til platformadministration',
        description: 'Returnerer aktive og deaktiverede foreninger med kontaktoplysninger og status. Kun superadmins har adgang.',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Foreningsoversigt uden cache.' },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Kun superadmins har adgang.' },
        },
      },
      post: {
        summary: 'Opret en forening',
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object',
          required: ['name', 'contactPerson'],
          properties: {
            name: { type: 'string', maxLength: 120 },
            contactPerson: {
              type: 'object', required: ['name', 'email', 'phone'],
              properties: {
                name: { type: 'string', maxLength: 120 },
                email: { type: 'string', format: 'email' },
                phone: { type: 'string', maxLength: 50 },
              },
            },
          },
        } } } },
        responses: {
          '201': { description: 'Foreningen er oprettet.' },
          '400': { description: 'Ugyldige foreningsoplysninger.' },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Kun superadmins har adgang.' },
        },
      },
    },
    '/platform/associations/{associationId}/status': {
      patch: {
        summary: 'Deaktiver eller genaktiver en forening',
        description: 'Bevarer foreningens historik og tilknyttede data. Deaktiverede foreningers rekvisitter skjules fra offentlig søgning, og nye lån kan ikke anmodes.',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'associationId', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } }],
        requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object', required: ['status'], properties: { status: { type: 'string', enum: ['active', 'disabled'] } },
        } } } },
        responses: {
          '200': { description: 'Foreningens status er opdateret.' },
          '400': { description: 'Ugyldig status.' },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Kun superadmins har adgang.' },
          '404': { description: 'Foreningen blev ikke fundet.' },
        },
      },
    },
    '/platform/associations/{associationId}/admins': {
      post: {
        summary: 'Opret og invitér en foreningsansvarlig',
        description: 'Opretter en bruger med rollen associationAdmin til den angivne aktive forening og sender et invitationslink.',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'associationId', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } }],
        requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object', required: ['firstName', 'lastName', 'userName', 'email'],
          properties: {
            firstName: { type: 'string', maxLength: 120 },
            lastName: { type: 'string', maxLength: 120 },
            userName: { type: 'string', minLength: 3, maxLength: 32 },
            email: { type: 'string', format: 'email' },
          },
        } } } },
        responses: {
          '201': { description: 'Foreningsansvarlig oprettet og invitation sendt.' },
          '400': { description: 'Ugyldige brugeroplysninger.' },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Kun superadmins har adgang.' },
          '404': { description: 'Foreningen blev ikke fundet.' },
          '409': { description: 'Foreningen er deaktiveret, brugernavnet er allerede i brug, eller e-mailen tilhører en anden almindelig konto.' },
          '503': { description: 'E-mailinvitation kunne ikke sendes.' },
        },
      },
    },
    '/platform/users': {
      get: {
        summary: 'Hent alle brugere til platformadministration',
        description: 'Returnerer brugerens navn, e-mail, rolle, forening og kontostatus. Adgangskoder, tokens og beskeder returneres ikke.',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Brugeroversigt uden cache.' },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Kun superadmins har adgang.' },
        },
      },
    },
    '/platform/users/{userId}/status': {
      patch: {
        summary: 'Spær eller genaktiver en bruger',
        description: 'Spærring bevarer brugerens historik og tilbagekalder adgang på næste API-kald. Den sidste aktive superadmin kan ikke spærres.',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'userId', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } }],
        requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object', required: ['status'], properties: { status: { type: 'string', enum: ['active', 'disabled'] } },
        } } } },
        responses: {
          '200': { description: 'Brugerens status er opdateret.' },
          '400': { description: 'Ugyldig status.' },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Kun superadmins har adgang.' },
          '404': { description: 'Brugeren blev ikke fundet.' },
          '409': { description: 'Den sidste aktive superadmin kan ikke spærres.' },
        },
      },
    },
    '/messages/conversations': {
      get: {
        summary: 'Hent personlige samtaler',
        description: 'Grupperer beskeder via deres svarreferencer, ikke efter emne. Kun samtaler med beskeder i den valgte mappe vises.',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'folder', in: 'query', required: true, schema: { type: 'string', enum: ['inbox', 'sent'] } }],
        responses: {
          '200': { description: 'Samtaler med rod-id, seneste besked i den valgte mappe og antal ulæste indgående beskeder.' },
          '400': { description: 'Ugyldig mappe.' },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Brugeren har ikke adgang til beskeder.' },
        },
      },
      '/messages/conversations/search': {
        post: {
          summary: 'Søg i personlige samtaler',
          description: 'Søger på tværs af indbakke og sendte i emne, beskedtekst og deltagernavne i hele samtalen. Resultater viser den seneste besked og markerer ikke beskeder som læst.',
          security: [{ bearerAuth: [] }],
          requestBody: { required: true, content: { 'application/json': { schema: {
            type: 'object', required: ['query'], properties: { query: { type: 'string', minLength: 1, maxLength: 5000 } },
          } } } },
          responses: {
            '200': { description: 'Matchende personlige samtaler.' },
            '400': { description: 'Ugyldig søgning.' },
            '401': { description: 'Login er påkrævet.' },
            '403': { description: 'Brugeren har ikke adgang til beskeder.' },
          },
        },
      },
    },
    '/messages/conversations/{messageId}': {
      get: {
        summary: 'Åbn en personlig samtale',
        description: 'Returnerer samtalens beskeder i kronologisk rækkefølge og markerer brugerens ulæste indgående beskeder som læst.',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'messageId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Samtalens beskeder.' },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Brugeren har ikke adgang til beskeder.' },
          '404': { description: 'Samtalen findes ikke eller er ikke tilgængelig.' },
        },
      },
    },
    '/messages/unread-count': {
      get: {
        summary: 'Hent antal ulæste personlige beskeder',
        description: 'Tæller kun den indloggede brugers ulæste indgående beskeder.',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Antal ulæste beskeder.', content: { 'application/json': { schema: {
            type: 'object', required: ['count'], properties: { count: { type: 'integer', minimum: 0 } },
          } } } },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Brugeren har ikke adgang til beskeder.' },
        },
      },
    },
    '/messages/recipients': {
      get: {
        summary: 'Hent mulige personlige beskedmodtagere',
        description: 'Returnerer foreningsansvarlige og rekvisitansvarlige på tværs af foreninger undtagen den aktuelle bruger, også når e-mailadressen ikke er bekræftet.',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Listen over modtagere med id, navn, forening og rolle.' },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Brugeren har ikke adgang til beskeder.' },
        },
      },
    },
    '/messages': {
      get: {
        summary: 'Hent personlige indgående eller sendte beskeder',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'folder', in: 'query', required: true, schema: { type: 'string', enum: ['inbox', 'sent'] } }],
        responses: {
          '200': { description: 'Personlige beskeder sorteret med den nyeste først. Læsning af listen ændrer ikke læsestatus.' },
          '400': { description: 'Ugyldig mappe.' },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Brugeren har ikke adgang til beskeder.' },
        },
      },
      post: {
        summary: 'Send en personlig besked',
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object', required: ['recipientId', 'subject', 'body'],
          properties: {
            recipientId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
            subject: { type: 'string', maxLength: 120 },
            body: { type: 'string', maxLength: 5000 },
            inReplyToId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
          },
        } } } },
        responses: {
          '201': { description: 'Beskeden er oprettet.' },
          '400': { description: 'Beskeden eller modtageren er ugyldig.' },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Brugeren har ikke adgang til beskeder.' },
        },
      },
    },
    '/messages/{messageId}': {
      get: {
        summary: 'Åbn en personlig besked',
        description: 'Kun afsender og modtager har adgang. En ulæst besked markeres som læst, når modtageren åbner den.',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'messageId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Beskedens oplysninger.' },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Brugeren har ikke adgang til beskeder.' },
          '404': { description: 'Beskeden findes ikke eller er ikke tilgængelig.' },
        },
      },
    },
    '/associations': {
      get: {
        summary: 'Hent foreningernes id og navn til søgefilteret',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Foreninger sorteret efter navn.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['associations'],
                  properties: {
                    associations: {
                      type: 'array',
                      items: {
                        type: 'object',
                        required: ['id', 'name'],
                        properties: {
                          id: { type: 'string' },
                          name: { type: 'string' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
        },
      },
    },
    '/associations/overview': {
      get: {
        summary: 'Hent foreningernes kontaktoplysninger og lageradresser',
        description: 'Tilgængelig for indloggede brugere. Lageradresser hentes via foreningernes tilknyttede id’er.',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Foreninger sorteret efter navn. Svaret caches ikke.',
            content: { 'application/json': { schema: {
              type: 'object',
              required: ['associations', 'currentAssociationId'],
              properties: { currentAssociationId: { type: 'string', description: 'Den indloggede brugers forenings-id.' }, associations: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['id', 'name', 'contactPerson', 'storageLocations', 'hasUnavailableContactInformation', 'hasUnavailableStorageLocations'],
                  properties: {
                    id: { type: 'string' },
                    name: { type: 'string', nullable: true, description: 'Null, hvis foreningens navn mangler eller er ugyldigt.' },
                    contactPerson: {
                      type: 'object', nullable: true, required: ['name', 'email', 'phone'],
                      properties: { name: { type: 'string' }, email: { type: 'string' }, phone: { type: 'string' } },
                    },
                    hasUnavailableContactInformation: { type: 'boolean', description: 'En eller flere kontaktoplysninger er ugyldige og kan ikke vises.' },
                    storageLocations: {
                      type: 'array',
                      items: {
                        type: 'object', required: ['id', 'address', 'postalCode', 'city'],
                        properties: { id: { type: 'string' }, address: { type: 'string' }, postalCode: { type: 'string' }, city: { type: 'string' } },
                      },
                      hasUnavailableStorageLocations: { type: 'boolean', description: 'En eller flere lagerreferencer er ugyldige eller kan ikke vises.' },
                    },
                  },
                },
              } },
            } } },
          },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '500': { description: 'Foreningsoplysninger kunne ikke hentes.' },
        },
      },
    },
    '/props/recent': {
      get: {
        summary: 'Hent de nyeste rekvisitter til forsiden',
        description: 'Højst otte rekvisitter, der er tilgængelige for udlån, sorteret efter oprettelsestid. For ældre rekvisitter uden oprettelsestid bruges tidspunktet fra MongoDB-id’et. Listen filtrerer ikke efter ledighed i en bestemt periode.',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Rekvisitter med samme offentlige kortoplysninger som søgeresultater.',
            content: { 'application/json': { schema: {
              type: 'object', required: ['results'], properties: {
                results: { type: 'array', maxItems: 8, items: {
                  type: 'object', required: ['id', 'name', 'description', 'imageIds', 'association'],
                  properties: {
                    id: { type: 'string' }, name: { type: 'string' }, description: { type: 'string' },
                    imageIds: { type: 'array', items: { type: 'string' } },
                    association: { type: 'object', required: ['id', 'name'], properties: { id: { type: 'string' }, name: { type: 'string' } } },
                  },
                } },
              },
            } } },
          },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '403': { description: 'Brugeren har ikke adgang til rekvisitsøgning.' },
          '500': { description: 'Rekvisitterne kunne ikke hentes.' },
        },
      },
    },
    '/props/search': {
      get: {
        summary: 'Søg i rekvisitter på tværs af foreninger',
        description: 'Søg delvist og uden forskel på store og små bogstaver i navn, beskrivelse og tags. Når både fra- og til-dato er angivet, udelades rekvisitter med overlappende reservationer eller godkendte lån. Start- og slutdato er inkluderet.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'q',
            in: 'query',
            required: false,
            schema: { type: 'string', minLength: 1, maxLength: 100 },
            description: 'Søgetekst, der matches mod navn, beskrivelse og tags. Mindst q eller associationId skal angives.',
          },
          {
            name: 'associationId',
            in: 'query',
            required: false,
            schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
            description: 'Filtrér til en forening.',
          },
          {
            name: 'fromDate',
            in: 'query',
            required: false,
            schema: { type: 'string', format: 'date' },
            description: 'Inklusiv startdato. Skal angives sammen med toDate.',
          },
          {
            name: 'toDate',
            in: 'query',
            required: false,
            schema: { type: 'string', format: 'date' },
            description: 'Inklusiv slutdato. Skal angives sammen med fromDate.',
          },
        ],
        responses: {
          '200': {
            description: 'Højst 50 matchende rekvisitter med offentlige kortoplysninger.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['results'],
                  properties: {
                    results: {
                      type: 'array',
                      items: {
                        type: 'object',
                        required: ['id', 'name', 'description', 'imageIds', 'association'],
                        properties: {
                          id: { type: 'string' },
                          name: { type: 'string' },
                          description: { type: 'string' },
                          imageIds: {
                            type: 'array',
                            items: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
                          },
                          association: {
                            type: 'object',
                            required: ['id', 'name'],
                            properties: {
                              id: { type: 'string' },
                              name: { type: 'string' },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          '400': { description: 'Søgetekst, forenings-id eller datointerval er ugyldigt.' },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '429': { description: 'For mange søgninger fra samme klient.' },
        },
      },
    },
    '/props/{propId}': {
      get: {
        summary: 'Hent detaljer om en tilgængelig rekvisit',
        description: 'Returnerer rekvisitoplysninger, ejerforeningens kontaktoplysninger, lageradresse, placering, optagede perioder og den indloggede forenings ventende låneperioder.',
        security: [{ bearerAuth: [] }],
        parameters: [{
          name: 'propId',
          in: 'path',
          required: true,
          schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
        }],
        responses: {
          '200': {
            description: 'Detaljer om rekvisitten.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['prop'],
                  properties: {
                    prop: {
                      type: 'object',
                      required: [
                        'id', 'name', 'description', 'imageIds', 'dimensions', 'quantity',
                        'colour', 'historicalPeriod', 'condition', 'tags', 'placement',
                        'storageLocation', 'association', 'occupiedPeriods', 'pendingLoanPeriods',
                      ],
                      properties: {
                        id: { type: 'string' },
                        name: { type: 'string' },
                        description: { type: 'string' },
                        imageIds: { type: 'array', items: { type: 'string' } },
                        dimensions: {
                          type: 'object',
                          required: ['height', 'width', 'depth', 'unit'],
                          properties: {
                            height: { type: 'number' },
                            width: { type: 'number' },
                            depth: { type: 'number' },
                            unit: { type: 'string' },
                          },
                        },
                        quantity: { type: 'number' },
                        colour: { type: 'string' },
                        historicalPeriod: { type: 'string' },
                        condition: { type: 'string' },
                        tags: { type: 'array', items: { type: 'string' } },
                        placement: { type: 'string' },
                        storageLocation: {
                          type: 'object',
                          required: ['address', 'postalCode', 'city'],
                          properties: {
                            address: { type: 'string' },
                            postalCode: { type: 'string' },
                            city: { type: 'string' },
                          },
                        },
                        association: {
                          type: 'object',
                          required: ['id', 'name', 'contactPerson'],
                          properties: {
                            id: { type: 'string' },
                            name: { type: 'string' },
                            contactPerson: {
                              type: 'object',
                              nullable: true,
                              properties: {
                                name: { type: 'string' },
                                email: { type: 'string' },
                                phone: { type: 'string' },
                              },
                            },
                          },
                        },
                        occupiedPeriods: {
                          type: 'array',
                          items: {
                            type: 'object',
                            required: ['id', 'type', 'startDate', 'endDate'],
                            properties: {
                              id: { type: 'string' },
                              type: { type: 'string', enum: ['reservation', 'loan'] },
                              startDate: { type: 'string', format: 'date' },
                              endDate: { type: 'string', format: 'date' },
                            },
                          },
                        },
                        pendingLoanPeriods: {
                          type: 'array',
                          description: 'Fremtidige ventende låneanmodninger fra brugerens egen forening.',
                          items: {
                            type: 'object',
                            required: ['startDate', 'endDate'],
                            properties: {
                              startDate: { type: 'string', format: 'date' },
                              endDate: { type: 'string', format: 'date' },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '403': { description: 'Brugeren har ikke søgeadgang.' },
          '404': { description: 'Rekvisitten blev ikke fundet eller er ikke tilgængelig.' },
        },
      },
    },
    '/props/{propId}/loans': {
      post: {
        summary: 'Anmod om at låne en rekvisit',
        description: 'Foreningsansvarlige og rekvisitansvarlige kan oprette en låneanmodning med status Afventer svar. Den indloggede bruger gemmes som anmoder. Et valgfrit aktivt projekt i lånerforeningen tilføjer rekvisitten til projektlisten. Højst ét ventende eller godkendt lån pr. projekt og rekvisit er tilladt; afsluttede lån kan efterfølges af en ny anmodning. Låneperioden vælges uafhængigt af projektperioden. Perioden afvises ved reservation, godkendt lån eller en overlappende ventende anmodning fra samme forening.',
        security: [{ bearerAuth: [] }],
        parameters: [{
          name: 'propId',
          in: 'path',
          required: true,
          schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
        }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['startDate', 'endDate'],
                properties: {
                  startDate: { type: 'string', format: 'date' },
                  endDate: { type: 'string', format: 'date' },
                  projectId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', description: 'Valgfrit id for et aktivt projekt i lånerforeningen.' },
                  borrowerMessage: {
                    type: 'string',
                    maxLength: 2000,
                    description: 'Valgfri besked til ejerforeningen. Indledende og afsluttende whitespace fjernes.',
                  },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Låneanmodningen blev sendt til ejerforeningen.' },
          '400': { description: 'Datoerne, beskeden eller projekt-id er ugyldige.' },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '403': { description: 'Brugeren mangler tilladelse til låneanmodning eller projektændring.' },
          '404': { description: 'Rekvisitten eller projektet blev ikke fundet.' },
          '409': { description: 'Rekvisitten er optaget, tilhører brugerens egen forening, projektet er afsluttet, eller projektet har allerede et aktivt lån eller en ventende anmodning.' },
          '429': { description: 'For mange låneanmodninger.' },
        },
      },
    },
    '/props/{propId}/images/{imageId}': {
      get: {
        summary: 'Hent et billede fra en tilgængelig søgeresultat-rekvisit',
        description: 'Kræver login med søgeadgang. Billedet returneres kun, hvis det stadig tilhører den angivne tilgængelige rekvisit.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'propId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
          },
          {
            name: 'imageId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
          },
        ],
        responses: {
          '200': {
            description: 'Billedet leveres som WebP.',
            content: { 'image/webp': { schema: { type: 'string', format: 'binary' } } },
          },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '403': { description: 'Brugeren har ikke søgeadgang.' },
          '404': { description: 'Rekvisitten er ikke tilgængelig, eller billedet tilhører ikke rekvisitten.' },
        },
      },
    },
    '/health': {
      get: {
        summary: 'Kontrollér backendens databaseforbindelse',
        responses: {
          '200': {
            description: 'Backend og database er tilgængelige.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['status', 'database'],
                  properties: {
                    status: { type: 'string', example: 'ok' },
                    database: { type: 'string', example: 'connected' },
                  },
                },
              },
            },
          },
          '503': {
            description: 'Databasen er ikke tilgængelig.',
          },
        },
      },
    },
    '/auth/login': {
      post: {
        summary: 'Log ind og få et bearer-token',
        description: 'Kræver en eksisterende bruger med et bcrypt-hash i passwordHash.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['userName', 'password'],
                properties: {
                  userName: { type: 'string', example: 'admin' },
                  password: { type: 'string', format: 'password', example: 'din-adgangskode' },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Login lykkedes. Tokenet udløber efter 15 minutter.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['tokenType', 'expiresIn', 'accessToken', 'user'],
                  properties: {
                    tokenType: { type: 'string', example: 'Bearer' },
                    expiresIn: { type: 'integer', example: 900 },
                    accessToken: { type: 'string' },
                    user: { $ref: '#/components/schemas/UserProfile' },
                  },
                },
              },
            },
          },
          '400': { description: 'Loginfelter mangler eller er ugyldige.' },
          '401': { description: 'Brugernavn eller adgangskode er forkert.' },
          '429': { description: 'For mange loginforsøg.' },
        },
      },
    },
    '/auth/forgot-password': {
      post: {
        summary: 'Anmod om et link til nulstilling af adgangskode',
        description: 'Brugernavn og e-mail skal matche samme konto. Svarteksten afslører ikke, om kontoen findes i systemet.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['userName', 'email'],
                properties: {
                  userName: { type: 'string', minLength: 3, maxLength: 32 },
                  email: { type: 'string', format: 'email', maxLength: 254 },
                },
              },
            },
          },
        },
        responses: {
          '202': { description: 'Hvis brugernavn og e-mail matcher, sendes et nulstillingslink.' },
          '400': { description: 'Brugernavn eller e-mail mangler eller er ugyldig.' },
          '429': { description: 'For mange forsøg.' },
          '503': { description: 'Mailafsendelse er ikke konfigureret eller tilgængelig.' },
        },
      },
    },
    '/auth/reset-password': {
      post: {
        summary: 'Nulstil adgangskode med et engangslink',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['token', 'newPassword'],
                properties: {
                  token: { type: 'string', minLength: 64, maxLength: 64 },
                  newPassword: {
                    type: 'string',
                    format: 'password',
                    description: 'Skal være 12-72 UTF-8 bytes.',
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Adgangskoden er nulstillet.' },
          '400': { description: 'Felter er ugyldige, eller tokenet er ugyldigt, brugt eller udløbet.' },
          '429': { description: 'For mange forsøg.' },
        },
      },
    },
    '/auth/accept-invitation': {
      post: {
        summary: 'Aktivér en inviteret bruger og vælg adgangskode',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['token', 'newPassword'],
                properties: {
                  token: { type: 'string', minLength: 64, maxLength: 64 },
                  newPassword: {
                    type: 'string',
                    format: 'password',
                    description: 'Skal være 12-72 UTF-8 bytes.',
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Kontoen er aktiveret.' },
          '400': { description: 'Felter er ugyldige, eller invitationslinket er brugt eller udløbet.' },
          '429': { description: 'For mange forsøg.' },
        },
      },
    },
    '/auth/email-verification': {
      post: {
        summary: 'Send bekræftelseslink til den indloggede brugers e-mail',
        security: [{ bearerAuth: [] }],
        responses: {
          '202': { description: 'Et link er sendt, hvis e-mailadressen ikke allerede er bekræftet.' },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '429': { description: 'For mange forsøg.' },
          '503': { description: 'Mailafsendelse er ikke konfigureret eller tilgængelig.' },
        },
      },
    },
    '/auth/confirm-email': {
      post: {
        summary: 'Bekræft e-mailadresse med et engangslink',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['token'],
                properties: {
                  token: { type: 'string', minLength: 64, maxLength: 64 },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'E-mailadressen er bekræftet.' },
          '400': { description: 'Bekræftelsestokenet er ugyldigt, brugt eller udløbet.' },
          '429': { description: 'For mange forsøg.' },
        },
      },
    },
    '/auth/me': {
      get: {
        summary: 'Hent profilen for den indloggede bruger',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Den autentificerede brugerprofil.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['user'],
                  properties: {
                    user: { $ref: '#/components/schemas/UserProfile' },
                  },
                },
              },
            },
          },
          '401': { description: 'Bearer-token mangler, er ugyldigt eller udløbet.' },
          '404': { description: 'Brugerens forening blev ikke fundet.' },
        },
      },
    },
    '/associations/current/projects': {
      post: {
        summary: 'Opret et projekt for den indloggede brugers forening',
        description: 'For foreningsansvarlige og rekvisitansvarlige. Forening og bruger bestemmes af login; projektet oprettes med status Aktivt.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'description', 'startDate', 'endDate'],
                properties: {
                  name: { type: 'string', minLength: 1, maxLength: 120 },
                  description: { type: 'string', maxLength: 2000, description: 'Kan være en tom streng.' },
                  startDate: { type: 'string', format: 'date' },
                  endDate: { type: 'string', format: 'date', description: 'Samme dag som eller efter startdatoen.' },
                },
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Projektet er oprettet.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['project'],
                  properties: {
                    project: {
                      type: 'object',
                      required: ['id', 'name', 'startDate', 'endDate', 'status'],
                      properties: {
                        id: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
                        name: { type: 'string' },
                        startDate: { type: 'string', format: 'date' },
                        endDate: { type: 'string', format: 'date' },
                        status: { type: 'string', enum: ['Aktivt'] },
                      },
                    },
                  },
                },
              },
            },
          },
          '400': { description: 'Projektoplysningerne er ugyldige.' },
          '401': { description: 'Login mangler, er ugyldigt eller udløbet.' },
          '403': { description: 'Brugeren har ikke adgang til at oprette projekter.' },
          '500': { description: 'Projektet kunne ikke oprettes.' },
        },
      },
      get: {
        summary: 'Hent projekter for den indloggede brugers forening',
        description: 'For foreningsansvarlige og rekvisitansvarlige. Status hentes fra databasen og ændres ikke automatisk efter slutdatoen.',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Foreningens projekter sorteret efter startdato.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['projects'],
                  properties: {
                    projects: {
                      type: 'array',
                      items: {
                        type: 'object',
                        required: ['id', 'name', 'startDate', 'endDate', 'status'],
                        properties: {
                          id: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
                          name: { type: 'string' },
                          startDate: { type: 'string', format: 'date' },
                          endDate: { type: 'string', format: 'date' },
                          status: { type: 'string', enum: ['Aktivt', 'Afsluttet'] },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          '401': { description: 'Login mangler, er ugyldigt eller udløbet.' },
          '403': { description: 'Brugeren har ikke adgang til projektoversigten.' },
          '500': { description: 'Projekterne kunne ikke læses eller indeholder ugyldige oplysninger.' },
        },
      },
    },
    '/associations/current/projects/{projectId}': {
      parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } }],
      get: {
        summary: 'Hent et projekt i brugerens forening til redigering',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Projekt med navn, beskrivelse, periode og status.',
            content: { 'application/json': { schema: { type: 'object', required: ['project'], properties: {
              project: { type: 'object', required: ['id', 'name', 'description', 'startDate', 'endDate', 'status'], properties: {
                id: { type: 'string' }, name: { type: 'string' }, description: { type: 'string' },
                startDate: { type: 'string', format: 'date' }, endDate: { type: 'string', format: 'date' },
                status: { type: 'string', enum: ['Aktivt', 'Afsluttet'] },
              } },
            } } } },
          },
          '401': { description: 'Login mangler eller er ugyldigt.' },
          '403': { description: 'Brugeren mangler adgang.' },
          '404': { description: 'Projektet findes ikke i brugerens forening.' },
          '500': { description: 'Projektet kunne ikke læses eller indeholder ugyldige oplysninger.' },
        },
      },
      patch: {
        summary: 'Redigér et projekt i brugerens forening',
        description: 'For foreningsansvarlige og rekvisitansvarlige. Status og oprettelsesoplysninger ændres ikke. Projektreservationer flyttes til den nye periode, hvis alle rekvisitter er ledige.',
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object', required: ['name', 'description', 'startDate', 'endDate'], properties: {
            name: { type: 'string', minLength: 1, maxLength: 120 },
            description: { type: 'string', maxLength: 2000 },
            startDate: { type: 'string', format: 'date' }, endDate: { type: 'string', format: 'date' },
          },
        } } } },
        responses: {
          '200': { description: 'Projektet er opdateret; svaret indeholder projektet med beskrivelse og status.' },
          '400': { description: 'Projektoplysningerne er ugyldige.' },
          '401': { description: 'Login mangler eller er ugyldigt.' },
          '403': { description: 'Brugeren mangler adgang.' },
          '404': { description: 'Projektet findes ikke i brugerens forening.' },
          '409': { description: 'En projektreservation kan ikke flyttes til den nye periode.' },
          '500': { description: 'Projektet kunne ikke opdateres.' },
        },
      },
    },
    '/associations/current/projects/{projectId}/props': {
      parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } }],
      get: {
        summary: 'Hent projektets rekvisitliste',
        description: 'For foreningsansvarlige og rekvisitansvarlige. Rekvisitter fra andre foreninger, tilknyttet via lån, markeres med external og ejerforeningens navn. Billeder og detaljeside er kun tilgængelige, når rekvisitten fortsat kan søges. Slettede rekvisitter vises med deres gemte navn og deleted: true.',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Projektets rekvisitter.', content: { 'application/json': { schema: {
            type: 'object', required: ['props'], properties: { props: { type: 'array', items: {
              type: 'object', required: ['propId', 'name', 'deleted'], properties: {
                propId: { type: 'string' }, name: { type: 'string' }, deleted: { type: 'boolean' },
                external: { type: 'boolean', description: 'Angives som true for en anden forenings rekvisit.' },
                associationName: { type: 'string', description: 'Ejerforeningen for en ekstern rekvisit.' },
                available: { type: 'boolean', description: 'Om en eksisterende ekstern rekvisit er tilgængelig i søgning.' },
                loan: { type: 'object', description: 'Aktivt eller seneste tilknyttede lån for en ekstern rekvisit. Ældre dubletter markeres med multipleActive.',
                  required: ['id', 'status', 'startDate', 'endDate'], properties: {
                    id: { type: 'string' }, status: { type: 'string', enum: ['Afventer svar', 'Godkendt', 'Afvist', 'Annulleret', 'Afleveret'] },
                    startDate: { type: 'string', format: 'date' }, endDate: { type: 'string', format: 'date' }, multipleActive: { type: 'boolean' },
                  } },
                description: { type: 'string', description: 'Angives for eksisterende rekvisitter.' },
                imageId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', description: 'Første billede, når et sådant findes.' },
                reservation: { type: 'object', description: 'Reservation knyttet til projektet, hvis den findes.', required: ['id', 'startDate', 'endDate'], properties: {
                  id: { type: 'string' }, startDate: { type: 'string', format: 'date' }, endDate: { type: 'string', format: 'date' },
                } },
              },
            } } },
          } } } },
          '401': { description: 'Login mangler eller er ugyldigt.' },
          '403': { description: 'Brugeren mangler adgang.' },
          '404': { description: 'Projektet findes ikke i brugerens forening.' },
          '500': { description: 'Listen kunne ikke læses eller indeholder ugyldige oplysninger.' },
        },
      },
      post: {
        summary: 'Tilføj en af foreningens rekvisitter til projektlisten',
        description: 'For foreningsansvarlige og rekvisitansvarlige, kun for aktive projekter. Tilføjelsen er kun planlægning og opretter ikke en reservation.',
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object', required: ['propId'], properties: { propId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } },
        } } } },
        responses: {
          '201': { description: 'Rekvisitten er tilføjet.', content: { 'application/json': { schema: {
            type: 'object', required: ['propId'], properties: { propId: { type: 'string' } },
          } } } },
          '400': { description: 'Rekvisit-id er ugyldigt.' },
          '401': { description: 'Login mangler eller er ugyldigt.' },
          '403': { description: 'Brugeren mangler adgang.' },
          '404': { description: 'Projektet eller rekvisitten findes ikke i brugerens forening.' },
          '409': { description: 'Projektet er afsluttet, eller rekvisitten er allerede på projektlisten.' },
          '500': { description: 'Rekvisitten kunne ikke tilføjes.' },
        },
      },
    },
    '/associations/current/projects/{projectId}/props/{propId}/reservation': {
      parameters: [
        { name: 'projectId', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } },
        { name: 'propId', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } },
      ],
      post: {
        summary: 'Reservér en rekvisit til et projekt',
        description: 'Reserverer en rekvisit på listen til et aktivt projekt i hele projektperioden. Eksisterende reservationer og godkendte lån må ikke overlappe.',
        security: [{ bearerAuth: [] }],
        responses: {
          '201': { description: 'Reservationen er oprettet.' },
          '401': { description: 'Login mangler eller er ugyldigt.' },
          '403': { description: 'Brugeren mangler adgang.' },
          '404': { description: 'Projektet eller rekvisitten på projektlisten blev ikke fundet.' },
          '409': { description: 'Projektet er afsluttet, eller rekvisitten er utilgængelig eller optaget.' },
          '500': { description: 'Reservationen kunne ikke oprettes.' },
        },
      },
    },
    '/associations/current/projects/{projectId}/props/{propId}': {
      parameters: [
        { name: 'projectId', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } },
        { name: 'propId', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } },
      ],
      delete: {
        summary: 'Fjern en rekvisit fra projektlisten',
        description: 'For foreningsansvarlige og rekvisitansvarlige. Fjerner koblingen, en eventuel projektreservation og projekt-id fra tilknyttede lån atomisk. Lånene og deres status, rekvisitten og andre reservationer bevares.',
        security: [{ bearerAuth: [] }],
        responses: {
          '204': { description: 'Rekvisitten er fjernet fra projektlisten.' },
          '401': { description: 'Login mangler eller er ugyldigt.' },
          '403': { description: 'Brugeren mangler adgang.' },
          '404': { description: 'Projektet eller rekvisitten på projektlisten blev ikke fundet.' },
          '500': { description: 'Rekvisitten kunne ikke fjernes.' },
        },
      },
    },
    '/associations/current/projects/{projectId}/complete': {
      post: {
        summary: 'Afslut et aktivt projekt i brugerens forening',
        description: 'For foreningsansvarlige og rekvisitansvarlige. Status ændres atomisk til Afsluttet; projektlisten, reservationer og lån bevares uændret. Nye rekvisitter og reservationer kan ikke tilføjes, før projektet genaktiveres.',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } }],
        responses: {
          '200': {
            description: 'Projektet er afsluttet.',
            content: { 'application/json': { schema: { type: 'object', required: ['id', 'status'], properties: {
              id: { type: 'string' }, status: { type: 'string', enum: ['Afsluttet'] },
            } } } },
          },
          '401': { description: 'Login mangler eller er ugyldigt.' },
          '403': { description: 'Brugeren mangler adgang.' },
          '404': { description: 'Projektet findes ikke i brugerens forening.' },
          '409': { description: 'Projektet er allerede afsluttet.' },
          '500': { description: 'Projektet kunne ikke afsluttes eller har ugyldig status.' },
        },
      },
    },
    '/associations/current/projects/{projectId}/reactivate': {
      post: {
        summary: 'Genaktivér et afsluttet projekt i brugerens forening',
        description: 'For foreningsansvarlige og rekvisitansvarlige. Status ændres atomisk til Aktivt; projektperioden, rekvisitlisten, reservationer og lån bevares uændret.',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } }],
        responses: {
          '200': { description: 'Projektet er genaktiveret.', content: { 'application/json': { schema: {
            type: 'object', required: ['id', 'status'], properties: { id: { type: 'string' }, status: { type: 'string', enum: ['Aktivt'] } },
          } } } },
          '401': { description: 'Login mangler eller er ugyldigt.' },
          '403': { description: 'Brugeren mangler adgang.' },
          '404': { description: 'Projektet findes ikke i brugerens forening.' },
          '409': { description: 'Projektet er allerede aktivt.' },
          '500': { description: 'Projektet kunne ikke genaktiveres eller har ugyldig status.' },
        },
      },
    },
    '/associations/current/loans': {
      get: {
        summary: 'Hent lån og udlån for den indloggede brugers forening',
        description: 'For foreningsansvarlige og rekvisitansvarlige. Retningen og modparten beregnes ud fra den indloggede forening.',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Foreningens lån og udlån.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['loans'],
                  properties: {
                    loans: {
                      type: 'array',
                      items: {
                        type: 'object',
                        required: ['id', 'type', 'propName', 'associationName', 'startDate', 'endDate', 'status'],
                        properties: {
                          id: { type: 'string', description: 'Lånets MongoDB-id.' },
                          type: { type: 'string', enum: ['loan', 'lending'], description: 'loan er lån, lending er udlån.' },
                          propName: { type: 'string' },
                          propId: { type: 'string', pattern: '^[a-f0-9]{24}$', description: 'Rekvisit-id, når detaljesiden er tilgængelig for den aktuelle forening.' },
                          imageId: { type: 'string', pattern: '^[a-f0-9]{24}$', description: 'Første aktuelle rekvisitbillede, hvis det findes.' },
                          associationName: { type: 'string', description: 'Modpartens foreningsnavn.' },
                          projectId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', description: 'Projekt-id, kun for lånerforeningens projektkoblede lån.' },
                          projectName: { type: 'string', description: 'Aktuelt projektnavn, kun for lånerforeningens projektkoblede lån.' },
                          startDate: { type: 'string', format: 'date' },
                          endDate: { type: 'string', format: 'date' },
                          status: { type: 'string', enum: ['Afventer svar', 'Godkendt', 'Afvist', 'Afleveret', 'Annulleret'] },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          '401': { description: 'Login mangler, er ugyldigt eller udløbet.' },
          '403': { description: 'Brugeren har ikke adgang til låneoversigten.' },
          '500': { description: 'Lånene eller deres tilknyttede rekvisitter og foreninger kunne ikke læses.' },
        },
      },
    },
    '/associations/current/loans/{loanId}/images/{imageId}': {
      get: {
        summary: 'Hent et billede af en rekvisit tilknyttet et lån',
        description: 'Kun brugere med adgang til lån i ejer- eller lånerforeningen kan hente billeder tilknyttet lånets rekvisit.',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'loanId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'imageId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'Rekvisitbilledet.', content: { 'image/webp': { schema: { type: 'string', format: 'binary' } } } },
          '401': { description: 'Login mangler, er ugyldigt eller udløbet.' },
          '403': { description: 'Brugeren har ikke adgang til lån.' },
          '404': { description: 'Lånet eller billedet blev ikke fundet.' },
        },
      },
    },
    '/associations/current/loans/{loanId}': {
      get: {
        summary: 'Hent detaljer om et lån for den indloggede brugers forening',
        description: 'For foreningsansvarlige og rekvisitansvarlige i ejer- eller lånerforeningen.',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'loanId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': {
            description: 'Lånets detaljer inklusiv anmoderens navn, lånerens eventuelle besked og en eventuel afvisningsforklaring.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['loan'],
                  properties: {
                    loan: {
                      type: 'object',
                      required: ['id', 'type', 'propName', 'associationName', 'startDate', 'endDate', 'status', 'borrowerMessage', 'rejectionReason', 'requesterName'],
                      properties: {
                        id: { type: 'string' },
                        type: { type: 'string', enum: ['loan', 'lending'] },
                        propName: { type: 'string' },
                        propId: { type: 'string', pattern: '^[a-f0-9]{24}$', description: 'Rekvisit-id, når detaljesiden er tilgængelig for den aktuelle forening.' },
                        imageId: { type: 'string', pattern: '^[a-f0-9]{24}$', description: 'Første aktuelle rekvisitbillede, hvis det findes.' },
                        associationName: { type: 'string', description: 'Modpartens foreningsnavn.' },
                        projectId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', description: 'Projekt-id, kun for lånerforeningens projektkoblede lån.' },
                        projectName: { type: 'string', description: 'Aktuelt projektnavn, kun for lånerforeningens projektkoblede lån.' },
                        startDate: { type: 'string', format: 'date' },
                        endDate: { type: 'string', format: 'date' },
                        status: { type: 'string', enum: ['Afventer svar', 'Godkendt', 'Afvist', 'Afleveret', 'Annulleret'] },
                        borrowerMessage: { type: 'string', nullable: true },
                        rejectionReason: { type: 'string', nullable: true },
                        requesterName: { type: 'string', nullable: true, description: 'Anmoderens aktuelle navn, hvis brugeren findes i lånerforeningen; ellers null.' },
                      },
                    },
                  },
                },
              },
            },
          },
          '401': { description: 'Login mangler, er ugyldigt eller udløbet.' },
          '403': { description: 'Brugeren har ikke adgang til låneoversigten.' },
          '404': { description: 'Lånet blev ikke fundet for den aktuelle forening.' },
          '500': { description: 'Lånet eller dets tilknyttede rekvisit og forening kunne ikke læses.' },
        },
      },
      patch: {
        summary: 'Behandl, afslut eller annullér et lån',
        description: 'Ejerforeningens foreningsansvarlige kan godkende eller afvise lån, der afventer svar. Ved afvisning gemmes en valgfri forklaring, og der sendes en personlig besked til en tilgængelig anmoder i lånerforeningen. Svaret indeholder notificationSent ved afvisning. Lånerforeningens foreningsansvarlige kan markere godkendte lån som afleveret. Lånerforeningens forenings- eller rekvisitansvarlige kan annullere lån, der afventer svar eller er godkendt. Ved aflevering eller annullering frigives rekvisitten straks. Godkendelse kræver en periode uden overlappende reservationer eller godkendte lån; start- og slutdag er inkluderet.',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'loanId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status'],
                properties: {
                  status: { type: 'string', enum: ['Godkendt', 'Afvist', 'Afleveret', 'Annulleret'] },
                  rejectionReason: { type: 'string', maxLength: 2000, description: 'Valgfri forklaring, kun ved afvisning.' },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Afgørelsen er gemt.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['status'],
                  properties: {
                    status: { type: 'string', enum: ['Godkendt', 'Afvist', 'Afleveret', 'Annulleret'] },
                    notificationSent: { type: 'boolean', description: 'Kun ved afvisning: om en personlig besked blev sendt til anmoderen.' },
                  },
                },
              },
            },
          },
          '400': { description: 'Ugyldig afgørelse.' },
          '401': { description: 'Login mangler, er ugyldigt eller udløbet.' },
          '403': { description: 'Brugeren har ikke rettighed til den ønskede handling.' },
          '404': { description: 'Lånet blev ikke fundet for den forening, som må udføre handlingen.' },
          '409': { description: 'Lånets status tillader ikke handlingen, rekvisitten mangler, eller perioden overlapper.' },
          '500': { description: 'Lånet kunne ikke behandles.' },
        },
      },
    },
    '/associations/current/users': {
      get: {
        summary: 'Hent brugere i den indloggede brugers forening',
        description: 'Kræver tilladelsen createAssociationUsers.',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Brugere i den aktuelle forening.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['users'],
                  properties: {
                    users: {
                      type: 'array',
                      items: { $ref: '#/components/schemas/AssociationUser' },
                    },
                  },
                },
              },
            },
          },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '403': { description: 'Kun foreningsansvarlige må administrere brugere.' },
        },
      },
      post: {
        summary: 'Opret en bruger og send et invitationslink',
        description: 'Foreningsansvarlige kan invitere rekvisitansvarlige eller søgebrugere. Linket udløber efter 24 timer.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['firstName', 'lastName', 'userName', 'email', 'role'],
                properties: {
                  firstName: { type: 'string', maxLength: 120 },
                  lastName: { type: 'string', maxLength: 120 },
                  userName: { type: 'string', minLength: 3, maxLength: 32 },
                  email: { type: 'string', format: 'email', maxLength: 254 },
                  role: { type: 'string', enum: ['propManager', 'searchUser'] },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Brugeren blev oprettet, og invitationen blev sendt.' },
          '400': { description: 'Brugeroplysningerne er ugyldige.' },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '403': { description: 'Kun foreningsansvarlige må administrere brugere.' },
          '409': { description: 'Brugernavnet er allerede i brug, eller e-mailen tilhører en anden almindelig konto.' },
          '503': { description: 'E-mailinvitationen kunne ikke sendes.' },
        },
      },
    },
    '/associations/current/users/{userId}/invitation': {
      post: {
        summary: 'Send invitation til en afventende bruger igen',
        description: 'Kræver tilladelsen createAssociationUsers. Brugeren skal tilhøre den aktuelle forening.',
        security: [{ bearerAuth: [] }],
        parameters: [{
          name: 'userId',
          in: 'path',
          required: true,
          schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
        }],
        responses: {
          '200': { description: 'Invitationen blev sendt igen med et nyt 24-timerslink.' },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '403': { description: 'Kun foreningsansvarlige må administrere brugere.' },
          '404': { description: 'Den afventende bruger blev ikke fundet i foreningen.' },
          '503': { description: 'E-mailinvitationen kunne ikke sendes.' },
        },
      },
    },
    '/associations/current/props': {
      post: {
        summary: 'Opret en rekvisit i den indloggede brugers forening',
        description: 'Kræver tilladelsen manageProps (foreningsansvarlig eller rekvisitansvarlig). Lageradressen skal tilhøre foreningen.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/AssociationPropUpdate' },
            },
          },
        },
        responses: {
          '201': {
            description: 'Rekvisitten er oprettet.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['message', 'prop'],
                  properties: {
                    message: { type: 'string' },
                    prop: { $ref: '#/components/schemas/AssociationProp' },
                  },
                },
              },
            },
          },
          '400': { description: 'Rekvisitoplysningerne eller lageradressen er ugyldige.' },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '403': { description: 'Brugeren må ikke oprette rekvisitter.' },
        },
      },
      get: {
        summary: 'Hent rekvisitter for den indloggede brugers forening',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Foreningens rekvisitter sorteret efter navn.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['props'],
                  properties: {
                    props: {
                      type: 'array',
                      items: { $ref: '#/components/schemas/AssociationProp' },
                    },
                  },
                },
              },
            },
          },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '403': { description: 'Brugeren må ikke søge i rekvisitter.' },
          '500': { description: 'En eller flere rekvisitter har ugyldige databaseoplysninger.' },
        },
      },
    },
    '/associations/current/props/{propId}/images': {
      post: {
        summary: 'Tilføj et billede til en af foreningens rekvisitter',
        description: 'Foreningsansvarlige og rekvisitansvarlige kan tilføje billeder. JPEG, PNG eller WebP; højst 5 MiB og 10 billeder pr. rekvisit. Billedet genkodes til WebP.',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'propId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        requestBody: {
          required: true,
          content: {
            'image/jpeg': { schema: { type: 'string', format: 'binary' } },
            'image/png': { schema: { type: 'string', format: 'binary' } },
            'image/webp': { schema: { type: 'string', format: 'binary' } },
          },
        },
        responses: {
          '201': {
            description: 'Billedet er tilføjet.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['imageId'],
                  properties: { imageId: { type: 'string' } },
                },
              },
            },
          },
          '400': { description: 'Ugyldigt billede eller billedgrænsen er nået.' },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Brugeren må ikke tilføje billeder.' },
          '404': { description: 'Rekvisitten blev ikke fundet i foreningen.' },
          '413': { description: 'Billedet er større end 5 MiB.' },
        },
      },
    },
    '/associations/current/props/{propId}/images/{imageId}': {
      parameters: [
        { name: 'propId', in: 'path', required: true, schema: { type: 'string' } },
        { name: 'imageId', in: 'path', required: true, schema: { type: 'string' } },
      ],
      get: {
        summary: 'Hent et billede af en af foreningens rekvisitter',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Billedet i WebP-format.',
            content: { 'image/webp': { schema: { type: 'string', format: 'binary' } } },
          },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Brugeren må ikke se rekvisitter.' },
          '404': { description: 'Billedet blev ikke fundet i foreningen.' },
        },
      },
      delete: {
        summary: 'Fjern et billede fra en af foreningens rekvisitter',
        description: 'Foreningsansvarlige og rekvisitansvarlige kan fjerne billeder.',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Billedet er fjernet.' },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Brugeren må ikke fjerne billeder.' },
          '404': { description: 'Billedet blev ikke fundet i foreningen.' },
        },
      },
    },
    '/associations/current/props/{propId}/reservations': {
      parameters: [
        { name: 'propId', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } },
      ],
      get: {
        summary: 'Hent reservationer for en af foreningens rekvisitter',
        description: 'Kræver tilladelsen manageProps. Returnerer perioder, der blokerer hele rekvisitten.',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Rekvisittens reservationer sorteret efter startdato.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['reservations'],
                  properties: {
                    reservations: {
                      type: 'array',
                      items: { $ref: '#/components/schemas/AssociationReservation' },
                    },
                  },
                },
              },
            },
          },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Brugeren må ikke administrere reservationer.' },
          '404': { description: 'Rekvisitten blev ikke fundet i foreningen.' },
        },
      },
      post: {
        summary: 'Reserver en rekvisit for en periode',
        description: 'Foreningsansvarlige og rekvisitansvarlige kan blokere hele rekvisitten. Datoerne er inklusive, og perioder må ikke overlappe.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['startDate', 'endDate'],
                properties: {
                  startDate: { type: 'string', format: 'date' },
                  endDate: { type: 'string', format: 'date' },
                },
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Reservationen er oprettet.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['message', 'reservation'],
                  properties: {
                    message: { type: 'string' },
                    reservation: { $ref: '#/components/schemas/AssociationReservation' },
                  },
                },
              },
            },
          },
          '400': { description: 'Datoerne er ugyldige.' },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Brugeren må ikke administrere reservationer.' },
          '404': { description: 'Rekvisitten blev ikke fundet i foreningen.' },
          '409': { description: 'Rekvisitten er utilgængelig eller allerede reserveret i perioden.' },
        },
      },
    },
    '/associations/current/props/{propId}/reservations/{reservationId}': {
      parameters: [
        { name: 'propId', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } },
        { name: 'reservationId', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } },
      ],
      delete: {
        summary: 'Fjern en reservation for en af foreningens rekvisitter',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Reservationen er fjernet.' },
          '401': { description: 'Login er påkrævet.' },
          '403': { description: 'Brugeren må ikke administrere reservationer.' },
          '404': { description: 'Reservationen blev ikke fundet i foreningen.' },
        },
      },
    },
    '/associations/current/props/{propId}': {
      patch: {
        summary: 'Opdatér en rekvisit i den indloggede brugers forening',
        description: 'Kræver tilladelsen manageProps (foreningsansvarlig eller rekvisitansvarlig). Rekvisitten og lageradressen skal tilhøre foreningen.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'propId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/AssociationPropUpdate' },
            },
          },
        },
        responses: {
          '200': {
            description: 'Rekvisitten er opdateret.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['message', 'prop'],
                  properties: {
                    message: { type: 'string' },
                    prop: { $ref: '#/components/schemas/AssociationProp' },
                  },
                },
              },
            },
          },
          '400': { description: 'Rekvisitoplysningerne eller lageradressen er ugyldige.' },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '403': { description: 'Brugeren må ikke redigere rekvisitter.' },
          '404': { description: 'Rekvisitten blev ikke fundet i foreningen.' },
        },
      },
      delete: {
        summary: 'Slet en rekvisit i den indloggede brugers forening',
        description: 'Kræver tilladelsen manageProps. Rekvisitter med lån, der afventer svar eller er godkendt, kan ikke slettes. Navnet bevares for afsluttede lån og projektlister; billeder og reservationer fjernes.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'propId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
          },
        ],
        responses: {
          '200': {
            description: 'Rekvisitten og dens billeder er slettet.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['message'],
                  properties: { message: { type: 'string' } },
                },
              },
            },
          },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '403': { description: 'Brugeren må ikke slette rekvisitter.' },
          '404': { description: 'Rekvisitten blev ikke fundet i foreningen.' },
          '409': { description: 'Rekvisitten har lån, der afventer svar eller er godkendt.' },
          '500': { description: 'Sletningen kunne ikke gennemføres, eller billedfiler kunne ikke ryddes efter sletning.' },
        },
      },
    },
    '/associations/current': {
      get: {
        summary: 'Hent oplysninger om den indloggede brugers forening',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Foreningens oplysninger og alle tilknyttede lageradresser.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['association'],
                  properties: {
                    association: { $ref: '#/components/schemas/AssociationProfile' },
                  },
                },
              },
            },
          },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '404': { description: 'Foreningen blev ikke fundet.' },
        },
      },
      patch: {
        summary: 'Opdatér foreningens navn og overordnede kontaktperson',
        description: 'Kræver rollen associationAdmin.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'contactPerson'],
                properties: {
                  name: { type: 'string', maxLength: 120 },
                  contactPerson: {
                    type: 'object',
                    required: ['name', 'email', 'phone'],
                    properties: {
                      name: { type: 'string', maxLength: 120 },
                      email: { type: 'string', format: 'email', maxLength: 254 },
                      phone: { type: 'string', maxLength: 50 },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Foreningens oplysninger blev opdateret.' },
          '400': { description: 'Foreningsoplysningerne er ugyldige.' },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '403': { description: 'Kun foreningsansvarlige må ændre oplysningerne.' },
          '404': { description: 'Foreningen blev ikke fundet.' },
        },
      },
    },
    '/associations/current/storage-locations': {
      post: {
        summary: 'Tilføj en lageradresse til den indloggede brugers forening',
        description: 'Kræver rollen associationAdmin.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['address', 'postalCode', 'city'],
                properties: {
                  address: { type: 'string', maxLength: 200 },
                  postalCode: { type: 'string', maxLength: 20 },
                  city: { type: 'string', maxLength: 100 },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Lageradressen blev tilføjet.' },
          '400': { description: 'Lageradressens oplysninger er ugyldige.' },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '403': { description: 'Kun foreningsansvarlige må tilføje lageradresser.' },
          '404': { description: 'Foreningen blev ikke fundet.' },
        },
      },
    },
    '/associations/current/storage-locations/{locationId}': {
      patch: {
        summary: 'Redigér en lageradresse for den indloggede brugers forening',
        description: 'Kræver rollen associationAdmin. Adressen skal være tilknyttet foreningen.',
        security: [{ bearerAuth: [] }],
        parameters: [{
          name: 'locationId',
          in: 'path',
          required: true,
          schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
        }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['address', 'postalCode', 'city'],
                properties: {
                  address: { type: 'string', maxLength: 200 },
                  postalCode: { type: 'string', maxLength: 20 },
                  city: { type: 'string', maxLength: 100 },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Lageradressen blev opdateret.' },
          '400': { description: 'Lageradressens oplysninger er ugyldige.' },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '403': { description: 'Kun foreningsansvarlige må ændre lageradresser.' },
          '404': { description: 'Foreningen eller lageradressen blev ikke fundet.' },
        },
      },
      delete: {
        summary: 'Fjern en lageradresse fra den indloggede brugers forening',
        description: 'Kræver rollen associationAdmin. Adressen skal være tilknyttet foreningen.',
        security: [{ bearerAuth: [] }],
        parameters: [{
          name: 'locationId',
          in: 'path',
          required: true,
          schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
        }],
        responses: {
          '200': { description: 'Lageradressen blev fjernet.' },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '403': { description: 'Kun foreningsansvarlige må fjerne lageradresser.' },
          '404': { description: 'Foreningen eller lageradressen blev ikke fundet.' },
        },
      },
    },
    '/auth/profile': {
      patch: {
        summary: 'Opdatér e-mailadressen for den indloggede bruger',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: {
                  email: { type: 'string', format: 'email', maxLength: 254 },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'E-mailadressen blev opdateret.' },
          '400': { description: 'E-mail mangler eller er ugyldig.' },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '409': { description: 'E-mailadressen er allerede knyttet til en anden konto af samme type.' },
          '404': { description: 'Brugeren findes ikke længere.' },
        },
      },
    },
    '/auth/password': {
      patch: {
        summary: 'Skift adgangskode for den indloggede bruger',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['currentPassword', 'newPassword'],
                properties: {
                  currentPassword: { type: 'string', format: 'password' },
                  newPassword: {
                    type: 'string',
                    format: 'password',
                    description: 'Skal være 12-72 UTF-8 bytes.',
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Adgangskoden blev opdateret.' },
          '400': { description: 'Felter mangler, ny adgangskode er ugyldig, eller nuværende adgangskode er forkert.' },
          '401': { description: 'Bearer-token mangler eller er ugyldigt.' },
          '404': { description: 'Brugeren findes ikke længere.' },
          '409': { description: 'Adgangskoden blev ændret samtidig.' },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      UserProfile: {
        type: 'object',
        required: [
          'userId',
          'firstName',
          'lastName',
          'userName',
          'email',
          'role',
          'associationId',
          'associationName',
        ],
        properties: {
          userId: { type: 'string', example: '0123456789abcdef01234567' },
          firstName: { type: 'string', example: 'Ada' },
          lastName: { type: 'string', example: 'Lovelace' },
          userName: { type: 'string', example: 'ada.l' },
          email: { type: 'string', format: 'email', example: 'ada@example.dk' },
          role: {
            type: 'string',
            enum: ['associationAdmin', 'propManager', 'searchUser', 'superAdmin'],
          },
          AssociationUser: {
            type: 'object',
            required: [
              'id',
              'firstName',
              'lastName',
              'userName',
              'email',
              'role',
              'status',
              'createdAt',
            ],
            properties: {
              id: { type: 'string', example: '0123456789abcdef01234567' },
              firstName: { type: 'string', example: 'Ada' },
              lastName: { type: 'string', example: 'Lovelace' },
              userName: { type: 'string', example: 'ada.l' },
              email: { type: 'string', format: 'email', example: 'ada@example.dk' },
              role: { type: 'string', enum: ['associationAdmin', 'propManager', 'searchUser'] },
              status: { type: 'string', enum: ['active', 'pending', 'unverified'] },
              createdAt: { type: 'string', format: 'date-time' },
            },
          },
          associationId: { type: 'string', nullable: true, example: 'fedcba9876543210fedcba98' },
          associationName: { type: 'string', nullable: true, example: 'Skarntyden' },
        },
      },
      AssociationProfile: {
        type: 'object',
        required: ['name', 'contactPerson', 'storageLocations'],
        properties: {
          name: { type: 'string', example: 'Esbjerg Amatør Teater Skantryden' },
          contactPerson: {
            type: 'object',
            nullable: true,
            description: 'Foreningens overordnede kontaktperson.',
            required: ['name', 'email', 'phone'],
            properties: {
              name: { type: 'string', example: 'Thomas Boulund Meng Hansen' },
              email: { type: 'string', format: 'email', example: 'thomas@example.dk' },
              phone: { type: 'string', example: '+45 60409598' },
            },
          },
          storageLocations: {
            type: 'array',
            description: 'Alle lageradresser refereret af storageLocationIds.',
            items: {
              type: 'object',
              required: ['id', 'address', 'postalCode', 'city'],
              properties: {
                id: { type: 'string', example: '6afebf6344bf850bfc30a250' },
                address: { type: 'string', example: 'Industrivej 7' },
                postalCode: { type: 'string', example: '6740' },
                city: { type: 'string', example: 'Bramming' },
              },
            },
          },
        },
      },
      AssociationProp: {
        type: 'object',
        required: [
          'id',
          'name',
          'description',
          'storageLocationId',
          'availability',
          'dimensions',
          'quantity',
          'colour',
          'placement',
          'tags',
          'condition',
          'historicalPeriod',
        ],
        properties: {
          id: { type: 'string', example: '6b002a5c3c49f74ff7188de8' },
          name: { type: 'string', example: 'Træstol' },
          description: { type: 'string', example: 'Mørk træstol med polstret sæde.' },
          storageLocationId: { type: 'string', example: '6afebf6344bf850bfc30a250' },
          availability: { type: 'boolean', example: true },
          dimensions: {
            type: 'object',
            required: ['height', 'width', 'depth', 'unit'],
            properties: {
              height: { type: 'number', example: 90 },
              width: { type: 'number', example: 45 },
              depth: { type: 'number', example: 45 },
              unit: { type: 'string', example: 'cm' },
            },
          },
          quantity: { type: 'number', example: 1 },
          colour: { type: 'string', example: 'Mørkebrun' },
          placement: { type: 'string', example: 'Reol 3' },
          tags: { type: 'array', items: { type: 'string' }, example: ['stol', 'træstol'] },
          condition: { type: 'string', example: 'God stand med lette brugsspor' },
          historicalPeriod: { type: 'string', example: '1920’erne' },
          imageIds: {
            type: 'array',
            items: { type: 'string' },
            description: 'Billed-id’er i visningsrækkefølge. Kan mangle for ældre rekvisitter.',
          },
        },
      },
      AssociationPropUpdate: {
        type: 'object',
        required: [
          'name',
          'description',
          'storageLocationId',
          'availability',
          'dimensions',
          'quantity',
          'colour',
          'placement',
          'tags',
          'condition',
          'historicalPeriod',
        ],
        properties: {
          name: { type: 'string', maxLength: 120 },
          description: { type: 'string', maxLength: 2000 },
          storageLocationId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
          availability: { type: 'boolean' },
          dimensions: {
            type: 'object',
            required: ['height', 'width', 'depth', 'unit'],
            properties: {
              height: { type: 'number', minimum: 0 },
              width: { type: 'number', minimum: 0 },
              depth: { type: 'number', minimum: 0 },
              unit: { type: 'string', minLength: 1, maxLength: 20 },
            },
          },
          quantity: { type: 'integer', minimum: 1 },
          colour: { type: 'string', maxLength: 80 },
          placement: { type: 'string', maxLength: 120 },
          tags: {
            type: 'array',
            maxItems: 30,
            items: { type: 'string', minLength: 1, maxLength: 50 },
          },
          condition: { type: 'string', maxLength: 500 },
          historicalPeriod: { type: 'string', maxLength: 100 },
        },
      },
      AssociationReservation: {
        type: 'object',
        required: ['id', 'propId', 'startDate', 'endDate', 'createdAt'],
        properties: {
          id: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
          propId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
          startDate: { type: 'string', format: 'date' },
          endDate: { type: 'string', format: 'date' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
    },
  },
} as const
